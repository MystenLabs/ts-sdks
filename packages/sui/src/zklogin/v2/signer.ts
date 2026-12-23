// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import type { ClientWithCoreApi } from '../../client/core.js';
import type { IntentScope } from '../../cryptography/intent.js';
import type { SignatureWithBytes } from '../../cryptography/keypair.js';
import { Signer } from '../../cryptography/keypair.js';
import type { SignatureScheme } from '../../cryptography/signature-scheme.js';
import { normalizeSuiAddress } from '../../utils/sui-types.js';
import type { ZkLoginPublicIdentifierV2 } from './publickey.js';
import {
	getZkLoginSignatureV2,
	parseZkpBundle,
	publicIdentifierFromZkpBundle,
} from './signature.js';
import type { ZkLoginSignatureV2Options } from './signature.js';

export interface ZkLoginSignerV2Options extends Omit<ZkLoginSignatureV2Options, 'userSignature'> {
	/** The ephemeral signer. Its public key must be the one in the nonce of the JWT. */
	ephemeralSigner: Signer;
	/**
	 * The expected address. The constructor throws if the signer has a different address. Pass it to
	 * find a missing `enclaveSig`: without one, the signer has the address for
	 * `enclaveRequired: false`.
	 */
	address?: string;
	/** Optional client, passed to the public key so that it can verify signatures. */
	client?: ClientWithCoreApi;
}

/**
 * A zkLogin v2 signer. It signs with the ephemeral signer, and then combines that signature with the
 * prover response into a zkLogin v2 signature.
 */
export class ZkLoginSignerV2 extends Signer {
	#ephemeralSigner: Signer;
	#zkpBundleBcs: string | Uint8Array;
	#enclaveSig?: string | Uint8Array;
	#publicKey: ZkLoginPublicIdentifierV2;

	constructor({
		ephemeralSigner,
		zkpBundleBcs,
		enclaveSig,
		address,
		client,
	}: ZkLoginSignerV2Options) {
		super();
		this.#ephemeralSigner = ephemeralSigner;
		this.#zkpBundleBcs = zkpBundleBcs;
		this.#enclaveSig = enclaveSig;
		this.#publicKey = publicIdentifierFromZkpBundle(parseZkpBundle(zkpBundleBcs), {
			enclaveRequired: enclaveSig !== undefined,
			client,
		});

		const derived = this.#publicKey.toSuiAddress();
		if (address !== undefined && derived !== normalizeSuiAddress(address)) {
			throw new Error(
				`zkLogin proof does not match the provided address (derived ${derived}, expected ` +
					`${address}). Check that enclaveSig is present only if the address requires it`,
			);
		}
	}

	override async signWithIntent(
		bytes: Uint8Array,
		intent: IntentScope,
	): Promise<SignatureWithBytes> {
		const { bytes: signedBytes, signature: userSignature } =
			await this.#ephemeralSigner.signWithIntent(bytes, intent);

		return {
			bytes: signedBytes,
			signature: getZkLoginSignatureV2({
				zkpBundleBcs: this.#zkpBundleBcs,
				userSignature,
				enclaveSig: this.#enclaveSig,
			}),
		};
	}

	sign(_data: Uint8Array): never {
		throw new Error(
			'ZkLoginSignerV2 does not support signing directly. Use signTransaction or signPersonalMessage instead',
		);
	}

	getKeyScheme(): SignatureScheme {
		return 'ZkLoginV2';
	}

	getPublicKey(): ZkLoginPublicIdentifierV2 {
		return this.#publicKey;
	}
}
