// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0
import { toBase64 } from '@mysten/bcs';

import type { SignatureScheme } from '../cryptography/index.js';
import { Signer } from '../cryptography/index.js';
import type { MultiSigPublicKey } from './publickey.js';

export class MultiSigSigner extends Signer {
	#pubkey: MultiSigPublicKey;
	#signers: Signer[];

	constructor(pubkey: MultiSigPublicKey, signers: Signer[] = []) {
		super();
		this.#pubkey = pubkey;
		this.#signers = signers;

		const members = pubkey.getPublicKeys();
		const used = new Set<number>();
		let combinedWeight = 0;

		for (const signer of signers) {
			// Match by key, not address: a signer's `toSuiAddress()` can be an account it signs for as
			// an alias, and a legacy zkLogin key derives a different address than it does as a member.
			const key = signer.getPublicKey();
			const index = members.findIndex(
				({ publicKey }) => publicKey.flag() === key.flag() && publicKey.equals(key),
			);

			if (index === -1) {
				throw new Error(`Signer ${key.toSuiAddress()} is not part of the MultiSig public key`);
			}
			if (used.has(index)) {
				throw new Error(`Can't create MultiSigSigner with duplicate signers`);
			}
			used.add(index);

			combinedWeight += members[index].weight;
		}

		if (combinedWeight < pubkey.getThreshold()) {
			throw new Error(`Combined weight of signers is less than threshold`);
		}
	}

	getKeyScheme(): SignatureScheme {
		return 'MultiSig';
	}

	getPublicKey(): MultiSigPublicKey {
		return this.#pubkey;
	}

	sign(_data: Uint8Array): never {
		throw new Error(
			'MultiSigSigner does not support signing directly. Use signTransaction or signPersonalMessage instead',
		);
	}

	async signTransaction(bytes: Uint8Array) {
		const signature = this.#pubkey.combinePartialSignatures(
			await Promise.all(
				this.#signers.map(async (signer) => (await signer.signTransaction(bytes)).signature),
			),
		);

		return {
			signature,
			bytes: toBase64(bytes),
		};
	}

	async signPersonalMessage(bytes: Uint8Array) {
		const signature = this.#pubkey.combinePartialSignatures(
			await Promise.all(
				this.#signers.map(async (signer) => (await signer.signPersonalMessage(bytes)).signature),
			),
		);

		return {
			signature,
			bytes: toBase64(bytes),
		};
	}
}
