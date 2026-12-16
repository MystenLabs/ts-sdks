// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0
import { KeyManagementServiceClient } from '@google-cloud/kms';
import type { PublicKey, SignatureFlag } from '@mysten/sui/cryptography';
import { SIGNATURE_FLAG_TO_SCHEME, Signer } from '@mysten/sui/cryptography';
import { MLDSA65_SIGNATURE_SIZE, MLDSA65PublicKey } from '@mysten/sui/keypairs/mldsa65';
import { Secp256k1PublicKey } from '@mysten/sui/keypairs/secp256k1';
import { Secp256r1PublicKey } from '@mysten/sui/keypairs/secp256r1';
import { fromBase64 } from '@mysten/sui/utils';

import { getConcatenatedSignature, publicKeyFromDER } from './utils.js';

type GcpKmsClient = Pick<
	KeyManagementServiceClient,
	'asymmetricSign' | 'cryptoKeyVersionPath' | 'getPublicKey'
>;

/**
 * Configuration options for initializing the GcpKmsSigner.
 */
export interface GcpKmsSignerOptions {
	/** The version name generated from `client.cryptoKeyVersionPath()` */
	versionName: string;
	/** Options for setting up the GCP KMS client */
	client: GcpKmsClient;
	/** Public key */
	publicKey: PublicKey;
}

/**
 * GCP KMS Signer integrates GCP Key Management Service (KMS) with the Sui blockchain
 * to provide signing capabilities using GCP-managed cryptographic keys.
 */
export class GcpKmsSigner extends Signer {
	#publicKey: PublicKey;
	/** GCP KMS client instance */
	#client: GcpKmsClient;
	/** GCP KMS version name (generated from `client.cryptoKeyVersionPath()`) */
	#versionName: string;

	/**
	 * Creates an instance of GcpKmsSigner. It's expected to call the static `fromOptions`
	 * or `fromVersionName` method to create an instance.
	 * For example:
	 * ```
	 * const signer = await GcpKmsSigner.fromVersionName(versionName);
	 * ```
	 * @throws Will throw an error if required GCP credentials are not provided.
	 */
	constructor({ versionName, client, publicKey }: GcpKmsSignerOptions) {
		super();
		if (!versionName) throw new Error('Version name is required');

		this.#client = client;
		this.#versionName = versionName;
		this.#publicKey = publicKey;
	}

	/**
	 * Retrieves the key scheme used by this signer.
	 * @returns `Secp256k1`, `Secp256r1` or `MLDSA65`, depending on the KMS key's algorithm.
	 */
	getKeyScheme() {
		return SIGNATURE_FLAG_TO_SCHEME[this.#publicKey.flag() as SignatureFlag];
	}

	/**
	 * Retrieves the public key associated with this signer.
	 * @returns The public key of the KMS key version.
	 */
	getPublicKey() {
		return this.#publicKey;
	}

	/**
	 * Signs the given data using GCP KMS.
	 * @param bytes - The data to be signed as a Uint8Array.
	 * @returns A promise that resolves to the signature as a Uint8Array.
	 * @throws Will throw an error if the public key is not initialized or if signing fails.
	 */
	async sign(bytes: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
		const [signResponse] = await this.#client.asymmetricSign({
			name: this.#versionName,
			data: bytes,
		});

		if (!signResponse.signature?.length) {
			throw new Error('No signature returned from GCP KMS');
		}

		const signature = Uint8Array.from(signResponse.signature as Uint8Array);
		const scheme = this.getKeyScheme();

		// Cloud KMS signs ML-DSA with pure ML-DSA and returns the raw FIPS 204 signature;
		// only the ECDSA schemes come back DER-encoded.
		if (scheme === 'MLDSA65') {
			if (signature.length !== MLDSA65_SIGNATURE_SIZE) {
				throw new Error(
					`Expected a ${MLDSA65_SIGNATURE_SIZE}-byte ML-DSA-65 signature from GCP KMS, got ${signature.length} bytes`,
				);
			}
			return signature;
		}

		return getConcatenatedSignature(signature, scheme);
	}

	/**
	 * Creates a GCP KMS signer from the provided options.
	 * Expects the credentials file to be set as an env variable
	 * (GOOGLE_APPLICATION_CREDENTIALS).
	 */
	static async fromOptions(options: {
		projectId: string;
		location: string;
		keyRing: string;
		cryptoKey: string;
		cryptoKeyVersion: string;
	}) {
		const client = new KeyManagementServiceClient();

		const versionName = client.cryptoKeyVersionPath(
			options.projectId,
			options.location,
			options.keyRing,
			options.cryptoKey,
			options.cryptoKeyVersion,
		);

		return new GcpKmsSigner({
			versionName,
			client,
			publicKey: await getPublicKey(client, versionName),
		});
	}

	static async fromVersionName(versionName: string) {
		const client = new KeyManagementServiceClient();
		return new GcpKmsSigner({
			versionName,
			client,
			publicKey: await getPublicKey(client, versionName),
		});
	}
}

// gRPC status code Cloud KMS returns when a request is missing a required field.
const INVALID_ARGUMENT = 3;

/**
 * Retrieves the public key associated with the given version name.
 */
async function getPublicKey(client: GcpKmsClient, versionName: string): Promise<PublicKey> {
	let response;
	try {
		[response] = await client.getPublicKey({ name: versionName });
	} catch (error) {
		// Cloud KMS rejects a request for a post-quantum key version unless it names a key
		// format, and reading the key's algorithm first needs a permission signers rarely have.
		if ((error as { code?: unknown }).code !== INVALID_ARGUMENT) throw error;
		[response] = await client.getPublicKey({ name: versionName, publicKeyFormat: 'NIST_PQC' });
	}

	switch (response.algorithm) {
		case 'EC_SIGN_SECP256K1_SHA256':
			return new Secp256k1PublicKey(compressedKeyFromPem(response.pem));
		case 'EC_SIGN_P256_SHA256':
			return new Secp256r1PublicKey(compressedKeyFromPem(response.pem));
		case 'PQ_SIGN_ML_DSA_65': {
			const data = response.publicKey?.data;
			if (!data?.length) throw new Error('No public key returned from GCP KMS');
			return new MLDSA65PublicKey(Uint8Array.from(data as Uint8Array));
		}
		default:
			throw new Error(`Unsupported algorithm: ${response.algorithm}`);
	}
}

function compressedKeyFromPem(pem: string | null | undefined) {
	if (!pem) throw new Error('No PEM key returned from GCP KMS');

	const base64 = pem
		.replace('-----BEGIN PUBLIC KEY-----', '')
		.replace('-----END PUBLIC KEY-----', '')
		.replace(/\s/g, '');

	return publicKeyFromDER(fromBase64(base64));
}
