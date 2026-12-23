// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { fromBase64, toBase64 } from '@mysten/bcs';
import { concatBytes } from '@noble/hashes/utils.js';

import type { ClientWithCoreApi } from '../../client/core.js';
import { PublicKey } from '../../cryptography/publickey.js';
import type { PublicKeyInitData } from '../../cryptography/publickey.js';
import { SIGNATURE_SCHEME_TO_FLAG } from '../../cryptography/signature-scheme.js';
import { verifyOnNode } from '../utils.js';

const MAX_ISS_LENGTH = 174;
const ADDRESS_SEED_LENGTH = 32;

/** Which second signature an address needs. The address commits to this byte. */
const SECOND_SIGNATURE_NONE = 0x00;
const SECOND_SIGNATURE_ENCLAVE = 0x01;

/**
 * A zkLogin v2 public identifier.
 *
 * Its bytes are: issuer length (1 byte) || issuer || second signature kind (1 byte) || address seed
 * (32 bytes). The Sui address is BLAKE2b-256(0x08 || these bytes).
 */
export class ZkLoginPublicIdentifierV2 extends PublicKey {
	#data: Uint8Array<ArrayBuffer>;
	#client?: ClientWithCoreApi;

	/**
	 * Create a new ZkLoginPublicIdentifierV2 object
	 * @param value zkLogin v2 public identifier as buffer or base-64 encoded string
	 */
	constructor(value: PublicKeyInitData, { client }: { client?: ClientWithCoreApi } = {}) {
		super();

		this.#data = typeof value === 'string' ? fromBase64(value) : Uint8Array.from(value);
		this.#client = client;

		const issLength = this.#data[0];
		if (!issLength || issLength > MAX_ISS_LENGTH) {
			throw new Error(`zkLogin issuer must have 1 to ${MAX_ISS_LENGTH} bytes`);
		}
		if (this.#data.length !== 1 + issLength + 1 + ADDRESS_SEED_LENGTH) {
			throw new Error('Invalid zkLogin v2 public identifier length');
		}
		const kind = this.#data[1 + issLength];
		if (kind !== SECOND_SIGNATURE_NONE && kind !== SECOND_SIGNATURE_ENCLAVE) {
			throw new Error(`Unknown zkLogin second signature kind ${kind}`);
		}
	}

	/** Whether signatures from this address need an enclave signature. */
	get enclaveRequired(): boolean {
		return this.#data[1 + this.#data[0]] === SECOND_SIGNATURE_ENCLAVE;
	}

	/** Return the byte array representation of the zkLogin v2 public identifier */
	toRawBytes(): Uint8Array<ArrayBuffer> {
		return this.#data;
	}

	/** Return the signature scheme flag of zkLogin v2 */
	flag(): number {
		return SIGNATURE_SCHEME_TO_FLAG['ZkLoginV2'];
	}

	/** Always throws, because only a Sui node can verify a zkLogin signature. */
	async verify(_message: Uint8Array, _signature: Uint8Array | string): Promise<boolean> {
		throw new Error(
			'zkLogin signatures can only be verified for personal messages and transactions',
		);
	}

	/** Verifies on a Sui node that the signature is valid for the provided PersonalMessage */
	override verifyPersonalMessage(
		message: Uint8Array,
		signature: Uint8Array | string,
	): Promise<boolean> {
		return verifyOnNode(this.#client, {
			address: this.toSuiAddress(),
			personalMessage: message,
			signature: typeof signature === 'string' ? signature : toBase64(signature),
		});
	}

	/** Verifies on a Sui node that the signature is valid for the provided Transaction */
	override verifyTransaction(
		transaction: Uint8Array,
		signature: Uint8Array | string,
	): Promise<boolean> {
		return verifyOnNode(this.#client, {
			address: this.toSuiAddress(),
			transaction,
			signature: typeof signature === 'string' ? signature : toBase64(signature),
		});
	}
}

/**
 * Derives the zkLogin v2 public identifier from the address seed and the exact issuer of the JWT.
 *
 * `enclaveRequired` changes the address. An address that requires the enclave needs an enclave
 * signature in each transaction.
 */
export function toZkLoginPublicIdentifierV2(
	addressSeed: Uint8Array,
	iss: string,
	options: { client?: ClientWithCoreApi; enclaveRequired: boolean },
): ZkLoginPublicIdentifierV2 {
	// Explicitly check for people not using typescript, because a wrong value gives a wrong address
	if (typeof options.enclaveRequired !== 'boolean') {
		throw new Error('enclaveRequired parameter must be specified');
	}
	// v1 gives both forms of the Google issuer one address. v2 accepts only the https form.
	if (iss === 'accounts.google.com') {
		throw new Error('zkLogin v2 supports only the Google issuer https://accounts.google.com');
	}
	const issBytes = new TextEncoder().encode(iss);
	if (issBytes.length > MAX_ISS_LENGTH) {
		throw new Error(`zkLogin issuer must have 1 to ${MAX_ISS_LENGTH} bytes`);
	}
	const kind = options.enclaveRequired ? SECOND_SIGNATURE_ENCLAVE : SECOND_SIGNATURE_NONE;

	return new ZkLoginPublicIdentifierV2(
		concatBytes(Uint8Array.of(issBytes.length), issBytes, Uint8Array.of(kind), addressSeed),
		{ client: options.client },
	);
}
