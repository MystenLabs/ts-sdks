// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { fromBase64 } from '@mysten/bcs';
import { isBytes } from '@noble/hashes/utils.js';

import type { PublicKey, SignatureFlag, SignatureScheme } from '../cryptography/index.js';
import { parseSerializedSignature, SIGNATURE_FLAG_TO_SCHEME } from '../cryptography/index.js';
import { Ed25519PublicKey } from '../keypairs/ed25519/publickey.js';
import { MLDSA65PublicKey } from '../keypairs/mldsa65/publickey.js';
import { PasskeyPublicKey } from '../keypairs/passkey/publickey.js';
import { Secp256k1PublicKey } from '../keypairs/secp256k1/publickey.js';
import { Secp256r1PublicKey } from '../keypairs/secp256r1/publickey.js';
import { Secp384r1PublicKey } from '../keypairs/secp384r1/publickey.js';
import { MultiSigPublicKey } from '../multisig/publickey.js';
import { ZkLoginPublicIdentifier } from '../zklogin/v1/publickey.js';
import { ZkLoginPublicIdentifierV2 } from '../zklogin/v2/publickey.js';
import type { ClientWithCoreApi } from '../client/core.js';
import { normalizeSuiAddress } from '../utils/sui-types.js';

/**
 * How to verify a signature: on a Sui node through `client`, or locally with `offline: true`.
 *
 * Pass `address` when checking a signature for an account; without it, any valid signature passes.
 *
 * With a client, the node checks the signature and, when `address` is given, that the signer is
 * `address` or one of its current address aliases (`checkAddressAliases`, default `true`; ignored
 * without `address`). Use a client for the network the account is on.
 *
 * Offline verification checks that the signer is `address` itself and can't verify zkLogin
 * signatures. It also accepts `address`'s own key after the account removed it from its alias set,
 * so use a client when that matters.
 *
 * Without `client` or `offline: true`, the helpers verify offline and log a warning.
 */
export type VerifyOptions =
	| { client: ClientWithCoreApi; offline?: false; address?: string; checkAddressAliases?: boolean }
	| { offline: true; address?: string };

type Scope = 'PersonalMessage' | 'TransactionData' | 'Raw';

const SCOPE_LABEL: Record<Scope, string> = {
	PersonalMessage: 'message',
	TransactionData: 'Transaction',
	Raw: 'data',
};

/**
 * Whether `signature` is a valid signature over `bytes`, verified locally. It can't check address
 * aliases or zkLogin signatures (it throws for zkLogin): for account checks, use
 * `client.verifySignature`.
 *
 * Returns `false` for an invalid signature or one not from `address`.
 */
export async function isValidSignature(
	bytes: Uint8Array,
	signature: string,
	options: { address?: string } = {},
): Promise<boolean> {
	return (
		'publicKey' in (await checkSignature(bytes, signature, 'Raw', { ...options, offline: true }))
	);
}

/**
 * Whether `signature` is a valid signature over the personal message `message` (a string is UTF-8
 * encoded, as in `client.verifySignature`). Returns `false` for an invalid signature, or one from a
 * signer not authorized for `address`. Throws for a zkLogin signature offline.
 * `checkAddressAliases` is ignored without `address`.
 */
export async function isValidPersonalMessageSignature(
	message: Uint8Array | string,
	signature: string,
	options: VerifyOptions,
): Promise<boolean> {
	return (
		'publicKey' in
		(await checkSignature(messageBytes(message), signature, 'PersonalMessage', options))
	);
}

/**
 * Whether `signature` is a valid signature over the transaction bytes. Returns `false` for an
 * invalid signature, or one from a signer not authorized for `address`. Throws for a zkLogin
 * signature offline. `checkAddressAliases` is ignored without `address`.
 */
export async function isValidTransactionSignature(
	transaction: Uint8Array,
	signature: string,
	options: VerifyOptions,
): Promise<boolean> {
	return 'publicKey' in (await checkSignature(transaction, signature, 'TransactionData', options));
}

/**
 * Verifies `signature` over `bytes` locally and returns the signer's public key. It can't check
 * address aliases or zkLogin signatures (it throws for zkLogin): for account checks, use
 * `client.verifySignature`, or {@link verifyPersonalMessageSignature} or
 * {@link verifyTransactionSignature} with a client.
 */
export async function verifySignature(
	bytes: Uint8Array,
	signature: string,
	options: { address?: string } = {},
): Promise<PublicKey> {
	return expectValid(await checkSignature(bytes, signature, 'Raw', { ...options, offline: true }));
}

/**
 * Verifies a personal message signature and returns the signer's public key. A string `message` is
 * UTF-8 encoded, as in `client.verifySignature`. Throws if the signature is invalid or its signer is
 * not authorized for `address`, and for the errors listed on
 * {@link isValidPersonalMessageSignature}. The returned key may belong to one of `address`'s
 * aliases, so use `address`, not `publicKey.toSuiAddress()`, as the account's identity.
 */
export async function verifyPersonalMessageSignature(
	message: Uint8Array | string,
	signature: string,
	options: VerifyOptions,
): Promise<PublicKey> {
	return expectValid(
		await checkSignature(messageBytes(message), signature, 'PersonalMessage', options),
	);
}

/**
 * Verifies a transaction signature and returns the signer's public key. Throws if the signature is
 * invalid or its signer is not authorized for `address`, and for the errors listed on
 * {@link isValidTransactionSignature}. The returned key may belong to one of `address`'s aliases,
 * so use `address`, not `publicKey.toSuiAddress()`, as the account's identity.
 */
export async function verifyTransactionSignature(
	transaction: Uint8Array,
	signature: string,
	options: VerifyOptions,
): Promise<PublicKey> {
	return expectValid(await checkSignature(transaction, signature, 'TransactionData', options));
}

function messageBytes(message: Uint8Array | string): Uint8Array {
	return typeof message === 'string' ? new TextEncoder().encode(message) : message;
}

type CheckResult = { publicKey: PublicKey } | { error: string };

function expectValid(result: CheckResult): PublicKey {
	if ('error' in result) {
		throw new Error(result.error);
	}
	return result.publicKey;
}

let warnedNoClient = false;

async function checkSignature(
	bytes: Uint8Array,
	signature: string,
	scope: Scope,
	options: VerifyOptions,
): Promise<CheckResult> {
	// 2.x verified offline without a client; keep that for callers not yet migrated.
	if (options?.offline !== true && !options?.client) {
		if (!warnedNoClient) {
			warnedNoClient = true;
			console.warn(
				'@mysten/sui/verify: no client given, verifying offline. Pass a client to check address aliases and zkLogin signatures, or `offline: true` to silence this warning.',
			);
		}
		options = { offline: true, address: options?.address };
	}

	const invalid = { error: `Signature is not valid for the provided ${SCOPE_LABEL[scope]}` };
	const parsed = tryParseSignature(signature, options.offline ? {} : { client: options.client });
	if (!parsed) return invalid;
	const address = options.address ? normalizeSuiAddress(options.address) : undefined;

	if (options.offline) {
		if (
			parsed.signatureScheme === 'ZkLogin' ||
			parsed.signatureScheme === 'ZkLoginV2' ||
			(parsed.signatureScheme === 'MultiSig' &&
				parsed.multisig.sigs.some((sig) => 'ZkLogin' in sig))
		) {
			throw new Error('zkLogin signatures cannot be verified offline: pass a client instead.');
		}
		const { publicKey, serializedSignature } = parsed;
		let valid: boolean;
		try {
			valid =
				scope === 'PersonalMessage'
					? await publicKey.verifyPersonalMessage(bytes, serializedSignature)
					: scope === 'TransactionData'
						? await publicKey.verifyTransaction(bytes, serializedSignature)
						: await publicKey.verify(bytes, serializedSignature);
		} catch (error) {
			// An error for bytes of the wrong type is the caller's mistake, not an invalid signature.
			if (!isBytes(bytes)) throw error;
			// The public key classes throw for some signatures that parse, such as an Ed25519 signature
			// of the wrong length or a multisig whose bitmap selects a member that does not exist.
			return invalid;
		}
		if (!valid) return invalid;
		if (address && !publicKey.verifyAddress(address)) {
			return { error: 'Signature is not valid for the provided address' };
		}
		return { publicKey };
	}

	const { publicKey } = parsed;
	// Without an address, check the signature against its own signer.
	const account = address
		? { address, checkAddressAliases: options.checkAddressAliases }
		: { address: publicKey.toSuiAddress(), checkAddressAliases: false };
	const result = await options.client.core.verifySignature(
		scope === 'PersonalMessage'
			? { personalMessage: bytes, signature, ...account }
			: { transaction: bytes, signature, ...account },
	);
	if (!result.valid) {
		return { error: `${invalid.error}${result.reason ? `: ${result.reason}` : ''}` };
	}

	// A zkLogin signature parses to the current address derivation; return the legacy one when
	// that is the address being verified.
	if (
		address &&
		publicKey instanceof ZkLoginPublicIdentifier &&
		publicKey.toSuiAddress() !== address &&
		publicKey.verifyAddress(address)
	) {
		return {
			publicKey: ZkLoginPublicIdentifier.fromBytes(publicKey.toRawBytes(), {
				client: options.client,
				legacyAddress: true,
			}),
		};
	}

	return { publicKey };
}

function parseSignature(signature: string, options: { client?: ClientWithCoreApi } = {}) {
	const parsedSignature = parseSerializedSignature(signature);

	if (parsedSignature.signatureScheme === 'MultiSig') {
		return {
			...parsedSignature,
			publicKey: new MultiSigPublicKey(parsedSignature.multisig.multisigPk, {
				client: options.client,
			}),
		};
	}

	return {
		...parsedSignature,
		publicKey: publicKeyFromRawBytes(
			parsedSignature.signatureScheme,
			parsedSignature.publicKey,
			options,
		),
	};
}

/** {@link parseSignature}, returning `null` instead of throwing on a malformed signature. */
function tryParseSignature(signature: string, options: { client?: ClientWithCoreApi } = {}) {
	try {
		return parseSignature(signature, options);
	} catch {
		return null;
	}
}

/**
 * Parses a public key. It doesn't verify a signature; `address` only asserts that the key derives
 * that address, with no address alias check.
 */
export function publicKeyFromRawBytes(
	signatureScheme: SignatureScheme,
	bytes: Uint8Array,
	{ client, address }: { client?: ClientWithCoreApi; address?: string } = {},
): PublicKey {
	address = address ? normalizeSuiAddress(address) : undefined;
	let publicKey: PublicKey;
	switch (signatureScheme) {
		case 'ED25519':
			publicKey = new Ed25519PublicKey(bytes);
			break;
		case 'Secp256k1':
			publicKey = new Secp256k1PublicKey(bytes);
			break;
		case 'Secp256r1':
			publicKey = new Secp256r1PublicKey(bytes);
			break;
		case 'MultiSig':
			publicKey = new MultiSigPublicKey(bytes, { client });
			break;
		case 'ZkLogin':
			publicKey = ZkLoginPublicIdentifier.fromBytes(bytes, { client, address });
			break;
		case 'ZkLoginV2':
			publicKey = new ZkLoginPublicIdentifierV2(bytes, { client });
			break;
		case 'Passkey':
			publicKey = new PasskeyPublicKey(bytes);
			break;
		case 'MLDSA65':
			publicKey = new MLDSA65PublicKey(bytes);
			break;
		case 'Secp384r1':
			publicKey = new Secp384r1PublicKey(bytes);
			break;
		default:
			throw new Error(`Unsupported signature scheme ${signatureScheme}`);
	}

	if (address && publicKey.toSuiAddress() !== address) {
		throw new Error(`Public key bytes do not match the provided address`);
	}

	return publicKey;
}

/** Parses a Sui-encoded (flag-prefixed) public key. See {@link publicKeyFromRawBytes}. */
export function publicKeyFromSuiBytes(
	publicKey: string | Uint8Array,
	options: { client?: ClientWithCoreApi; address?: string } = {},
) {
	const bytes = typeof publicKey === 'string' ? fromBase64(publicKey) : publicKey;

	const signatureScheme = SIGNATURE_FLAG_TO_SCHEME[bytes[0] as SignatureFlag];

	return publicKeyFromRawBytes(signatureScheme, bytes.slice(1), options);
}
