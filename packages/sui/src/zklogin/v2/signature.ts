// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { fromBase64, toBase64 } from '@mysten/bcs';
import { concatBytes } from '@noble/hashes/utils.js';

import type { ClientWithCoreApi } from '../../client/core.js';
import { bytesEqual } from '../../cryptography/publickey.js';
import { SIGNATURE_SCHEME_TO_FLAG } from '../../cryptography/signature-scheme.js';
import { verifyExtendedClaim } from '../jwt-utils.js';
import type { ZkLoginInputsV2 } from './bcs.js';
import { zkLoginSignatureV2Head, zkpBundle } from './bcs.js';
import type { ZkLoginPublicIdentifierV2 } from './publickey.js';
import { toZkLoginPublicIdentifierV2 } from './publickey.js';

// The byte before the second signature.
const NO_SECOND_SIGNATURE = 0x00;
const ENCLAVE_SIGNATURE = 0x01;

export interface ZkLoginSignatureV2Options {
	/** `zkpBundleBcs` from the prover response, as base64 or bytes. It contains the max epoch. */
	zkpBundleBcs: string | Uint8Array;
	/** The serialized signature of the ephemeral key, as base64 or bytes. */
	userSignature: string | Uint8Array;
	/**
	 * One entry of `enclaveSigs` from the prover response, as base64 or bytes. Required if the
	 * address was computed with `enclaveRequired: true`. Otherwise, omit it.
	 */
	enclaveSig?: string | Uint8Array;
}

export interface ParsedZkLoginSignatureV2 {
	zkpBundleBcs: Uint8Array;
	/** The decoded `zkpBundleBcs`. */
	zkpBundle: ZkLoginInputsV2;
	userSignature: Uint8Array;
	enclaveSig?: Uint8Array;
}

function toBytes(value: string | Uint8Array): Uint8Array {
	return typeof value === 'string' ? fromBase64(value) : value;
}

/**
 * Serializes a zkLogin v2 signature. It copies the zkp bundle and the enclave signature from the
 * prover response and does not decode them.
 */
export function getZkLoginSignatureV2({
	zkpBundleBcs,
	userSignature,
	enclaveSig,
}: ZkLoginSignatureV2Options): string {
	if (enclaveSig?.length === 0) {
		throw new Error('zkLogin enclaveSig must not be empty');
	}
	const head = zkLoginSignatureV2Head
		.serialize({
			V2: { zkpBundleBcs: toBytes(zkpBundleBcs), userSignature: toBytes(userSignature) },
		})
		.toBytes();
	const secondSignature =
		enclaveSig === undefined
			? Uint8Array.of(NO_SECOND_SIGNATURE)
			: concatBytes(Uint8Array.of(ENCLAVE_SIGNATURE), toBytes(enclaveSig));

	return toBase64(
		concatBytes(Uint8Array.of(SIGNATURE_SCHEME_TO_FLAG.ZkLoginV2), head, secondSignature),
	);
}

/** Decodes a zkp bundle. Throws for an unknown version and for extra bytes. */
export function parseZkpBundle(zkpBundleBcs: string | Uint8Array): ZkLoginInputsV2 {
	const bytes = toBytes(zkpBundleBcs);
	const bundle = zkpBundle.parse(bytes);
	if (!bytesEqual(zkpBundle.serialize(bundle).toBytes(), bytes)) {
		throw new Error('Invalid zkLogin v2 zkp bundle');
	}
	return bundle.V2;
}

/** Returns the public identifier of the user that a zkp bundle belongs to. */
export function publicIdentifierFromZkpBundle(
	{ extIssAscii, addressSeedSha256 }: ZkLoginInputsV2,
	options: { client?: ClientWithCoreApi; enclaveRequired: boolean },
): ZkLoginPublicIdentifierV2 {
	const [name, iss] = verifyExtendedClaim(extIssAscii);
	if (name !== 'iss' || typeof iss !== 'string') {
		throw new Error('Invalid zkLogin v2 issuer claim');
	}
	return toZkLoginPublicIdentifierV2(addressSeedSha256, iss, options);
}

/**
 * Parses a serialized zkLogin v2 signature, including its scheme flag. It does not check the content
 * of the user signature or the enclave signature.
 */
export function parseZkLoginSignatureV2(signature: string | Uint8Array): ParsedZkLoginSignatureV2 {
	const bytes = toBytes(signature);
	if (bytes[0] !== SIGNATURE_SCHEME_TO_FLAG.ZkLoginV2) {
		throw new Error('Invalid signature scheme');
	}

	const head = zkLoginSignatureV2Head.parse(bytes.slice(1));
	const secondSignature = bytes.slice(1 + zkLoginSignatureV2Head.serialize(head).toBytes().length);
	const parts = {
		...head.V2,
		enclaveSig: secondSignature[0] === ENCLAVE_SIGNATURE ? secondSignature.slice(1) : undefined,
	};
	// This refuses an unknown second signature, and lengths that are not canonical.
	if (getZkLoginSignatureV2(parts) !== toBase64(bytes)) {
		throw new Error('Invalid zkLogin v2 signature');
	}

	return { ...parts, zkpBundle: parseZkpBundle(parts.zkpBundleBcs) };
}

export function parseSerializedZkLoginSignatureV2(signature: string) {
	const zkLoginV2 = parseZkLoginSignatureV2(signature);
	const publicIdentifier = publicIdentifierFromZkpBundle(zkLoginV2.zkpBundle, {
		enclaveRequired: zkLoginV2.enclaveSig !== undefined,
	});
	return {
		serializedSignature: signature,
		signatureScheme: 'ZkLoginV2' as const,
		zkLoginV2,
		signature: fromBase64(signature),
		publicKey: publicIdentifier.toRawBytes(),
	};
}
