// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { isValidSuiAddress, normalizeSuiAddress } from '../utils/sui-types.js';
import type { IntentScope } from './intent.js';
import type { PublicKey } from './publickey.js';
import type { SignatureScheme } from './signature-scheme.js';
import { Signer } from './keypair.js';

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
}
