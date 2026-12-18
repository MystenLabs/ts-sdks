// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { bcs, toBase64 } from '@mysten/bcs';
import { blake2b } from '@noble/hashes/blake2.js';
import { bech32 } from '@scure/base';

import type { IntentScope } from './intent.js';
import { messageWithIntent } from './intent.js';
import type { PublicKey } from './publickey.js';
import { SIGNATURE_FLAG_TO_SCHEME, SIGNATURE_SCHEME_TO_FLAG } from './signature-scheme.js';
import type { SignatureScheme } from './signature-scheme.js';
import { toSerializedSignature } from './signature.js';
import type { Transaction } from '../transactions/Transaction.js';
import type { ClientWithCoreApi, SuiClientTypes } from '../client/index.js';
import { isValidSuiAddress, normalizeSuiAddress } from '../utils/sui-types.js';

export const PRIVATE_KEY_SIZE = 32;
export const LEGACY_PRIVATE_KEY_SIZE = 64;
/** Secp384r1 secret keys are 48-byte scalars; every other scheme uses {@link PRIVATE_KEY_SIZE}. */
export const SECP384R1_PRIVATE_KEY_SIZE = 48;
export const SUI_PRIVATE_KEY_PREFIX = 'suiprivkey';
// bech32 rejects strings over 90 characters by default, and a Secp384r1 key encodes to 96.
const SUI_PRIVATE_KEY_MAX_LENGTH = 96;

function privateKeySize(scheme: SignatureScheme) {
	return scheme === 'Secp384r1' ? SECP384R1_PRIVATE_KEY_SIZE : PRIVATE_KEY_SIZE;
}

export type ParsedKeypair = {
	scheme: SignatureScheme;
	secretKey: Uint8Array;
};

export interface SignatureWithBytes {
	bytes: string;
	signature: string;
}

export interface SignAndExecuteOptions {
	transaction: Transaction;
	client: ClientWithCoreApi;
}

/**
 * TODO: Document
 */
export abstract class Signer {
	abstract sign(bytes: Uint8Array): Promise<Uint8Array<ArrayBuffer>>;
	/**
	 * Sign messages with a specific intent. By combining the message bytes with the intent before hashing and signing,
	 * it ensures that a signed message is tied to a specific purpose and domain separator is provided
	 */
	async signWithIntent(bytes: Uint8Array, intent: IntentScope): Promise<SignatureWithBytes> {
		const intentMessage = messageWithIntent(intent, bytes);
		const digest = blake2b(intentMessage, { dkLen: 32 });

		const signature = toSerializedSignature({
			signature: await this.sign(digest),
			signatureScheme: this.getKeyScheme(),
			publicKey: this.getPublicKey(),
		});

		return {
			signature,
			bytes: toBase64(bytes),
		};
	}
	/**
	 * Signs provided transaction by calling `signWithIntent()` with a `TransactionData` provided as intent scope
	 */
	async signTransaction(bytes: Uint8Array) {
		return this.signWithIntent(bytes, 'TransactionData');
	}
	/**
	 * Signs provided personal message by calling `signWithIntent()` with a `PersonalMessage` provided as intent scope
	 */
	async signPersonalMessage(bytes: Uint8Array) {
		const { signature } = await this.signWithIntent(
			bcs.byteVector().serialize(bytes).toBytes(),
			'PersonalMessage',
		);

		return {
			bytes: toBase64(bytes),
			signature,
		};
	}

	async signAndExecuteTransaction({
		transaction,
		client,
	}: SignAndExecuteOptions): Promise<
		SuiClientTypes.TransactionResult<{ transaction: true; effects: true }>
	> {
		transaction.setSenderIfNotSet(this.toSuiAddress());
		const bytes = await transaction.build({ client });
		const { signature } = await this.signTransaction(bytes);

		return client.core.executeTransaction({
			transaction: bytes,
			signatures: [signature],
			include: { transaction: true, effects: true },
		});
	}

	/**
	 * The address this signer signs for, used as the sender of transactions it executes. Defaults to
	 * the address derived from `getPublicKey()`; signers for an account that signs through an address
	 * alias return the account's address instead.
	 */
	toSuiAddress(): string {
		return this.getPublicKey().toSuiAddress();
	}

	/**
	 * Signs for `address`, an account that has this signer's address as an alias. The same as
	 * `new AccountSigner(this, { address })`.
	 */
	forAddress(address: string): AccountSigner {
		return new AccountSigner(this, { address });
	}

	/**
	 * Get the key scheme of the keypair: Secp256k1 or ED25519
	 */
	abstract getKeyScheme(): SignatureScheme;

	/**
	 * The public key for this keypair
	 */
	abstract getPublicKey(): PublicKey;
}

export abstract class Keypair extends Signer {
	/**
	 * This returns the Bech32 secret key string for this keypair.
	 */
	abstract getSecretKey(): string;
}

/**
 * Signs for an account with the key of one of its address aliases. `toSuiAddress()` returns the
 * account's address, so transactions and SDK helpers that use the signer's address act as the
 * account. `getPublicKey()` and signing come from the wrapped signer.
 */
export class AccountSigner extends Signer {
	#signer: Signer;
	#address: string;

	constructor(signer: Signer, { address }: { address: string }) {
		super();
		if (!address || !isValidSuiAddress(normalizeSuiAddress(address))) {
			throw new Error(`Invalid account address: ${address}`);
		}
		this.#signer = signer;
		this.#address = normalizeSuiAddress(address);
	}

	override toSuiAddress(): string {
		return this.#address;
	}

	override getKeyScheme(): SignatureScheme {
		return this.#signer.getKeyScheme();
	}

	override getPublicKey(): PublicKey {
		return this.#signer.getPublicKey();
	}

	// Every signing method is delegated, not just `sign`: ZkLoginSigner and PasskeyKeypair override
	// `signWithIntent`, and MultiSigSigner overrides `signTransaction` and `signPersonalMessage`.
	override sign(bytes: Uint8Array) {
		return this.#signer.sign(bytes);
	}

	override signWithIntent(bytes: Uint8Array, intent: IntentScope) {
		return this.#signer.signWithIntent(bytes, intent);
	}

	override signTransaction(bytes: Uint8Array) {
		return this.#signer.signTransaction(bytes);
	}

	override signPersonalMessage(bytes: Uint8Array) {
		return this.#signer.signPersonalMessage(bytes);
	}

	/** Wraps the inner signer, so wrappers don't nest. */
	override forAddress(address: string): AccountSigner {
		return new AccountSigner(this.#signer, { address });
	}
}

/**
 * This returns an ParsedKeypair object based by validating the
 * Bech32 encoded string starting with `suiprivkey` (33 bytes, or 49 for
 * Secp384r1), and parse out the signature scheme and the private key in bytes.
 */
export function decodeSuiPrivateKey(value: string): ParsedKeypair {
	const { prefix, words } = bech32.decode(
		value as `${string}1${string}`,
		SUI_PRIVATE_KEY_MAX_LENGTH,
	);
	if (prefix !== SUI_PRIVATE_KEY_PREFIX) {
		throw new Error('invalid private key prefix');
	}
	const extendedSecretKey = new Uint8Array(bech32.fromWords(words));
	const secretKey = extendedSecretKey.slice(1);
	const signatureScheme =
		SIGNATURE_FLAG_TO_SCHEME[extendedSecretKey[0] as keyof typeof SIGNATURE_FLAG_TO_SCHEME];
	if (secretKey.length !== privateKeySize(signatureScheme)) {
		throw new Error('Invalid bytes length');
	}

	return {
		scheme: signatureScheme,
		secretKey: secretKey,
	};
}

/**
 * This returns a Bech32 encoded string starting with `suiprivkey`,
 * encoding `flag || bytes` for the given private key (32 bytes, or 48 for
 * Secp384r1) and its signature scheme.
 */
export function encodeSuiPrivateKey(bytes: Uint8Array, scheme: SignatureScheme): string {
	if (bytes.length !== privateKeySize(scheme)) {
		throw new Error('Invalid bytes length');
	}
	const flag = SIGNATURE_SCHEME_TO_FLAG[scheme];
	const privKeyBytes = new Uint8Array(bytes.length + 1);
	privKeyBytes.set([flag]);
	privKeyBytes.set(bytes, 1);
	return bech32.encode(
		SUI_PRIVATE_KEY_PREFIX,
		bech32.toWords(privKeyBytes),
		SUI_PRIVATE_KEY_MAX_LENGTH,
	);
}
