// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0
import { generateKeyPairSync, sign } from 'node:crypto';
import type { KeyObject } from 'node:crypto';

import { vi } from 'vitest';
import type { Mock } from 'vitest';

export type FakeAlgorithm =
	'EC_SIGN_SECP256K1_SHA256' | 'EC_SIGN_P256_SHA256' | 'PQ_SIGN_ML_DSA_65';

export const INVALID_ARGUMENT = 3;

interface PublicKeyResponse {
	algorithm: string;
	pem: string;
	publicKeyFormat?: string;
	publicKey?: { data: Buffer };
}

export interface FakeKms {
	client: {
		getPublicKey: FakeKms['getPublicKey'];
		asymmetricSign: FakeKms['asymmetricSign'];
		cryptoKeyVersionPath: Mock;
	};
	getPublicKey: Mock<
		(request: { name: string; publicKeyFormat?: string }) => Promise<[PublicKeyResponse]>
	>;
	asymmetricSign: Mock<
		(request: { name: string; data?: Uint8Array }) => Promise<[{ signature: Buffer }]>
	>;
	/** The raw FIPS 204 public key, for ML-DSA keys. */
	rawPublicKey(): Buffer | undefined;
}

export function grpcError(code: number, message: string) {
	return Object.assign(new Error(`${code} ${message}`), { code, details: message });
}

/**
 * A stand-in for Cloud KMS that follows the documented API contract, signing with Node's
 * OpenSSL so the SDK's own crypto never checks itself:
 * - getPublicKey without a format returns `pem` for EC keys and rejects PQ keys with
 *   INVALID_ARGUMENT; `NIST_PQC` returns the raw FIPS 204 key and is rejected for EC keys.
 * - asymmetricSign signs `data`: ECDSA over its SHA-256 with a DER signature, pure ML-DSA
 *   with an empty context and a raw FIPS 204 signature.
 */
export function createFakeKms(algorithm: FakeAlgorithm): FakeKms {
	const isPq = algorithm === 'PQ_SIGN_ML_DSA_65';
	const { publicKey, privateKey } = isPq
		? generateKeyPairSync('ml-dsa-65')
		: generateKeyPairSync('ec', {
				namedCurve: algorithm === 'EC_SIGN_SECP256K1_SHA256' ? 'secp256k1' : 'prime256v1',
			});

	const getPublicKey: FakeKms['getPublicKey'] = vi.fn(
		async ({
			publicKeyFormat,
		}: {
			name: string;
			publicKeyFormat?: string;
		}): Promise<[PublicKeyResponse]> => {
			if (!publicKeyFormat) {
				if (isPq) {
					throw grpcError(INVALID_ARGUMENT, 'INVALID_ARGUMENT: public_key_format is required');
				}
				return [{ algorithm, pem: publicKey.export({ format: 'pem', type: 'spki' }) as string }];
			}
			if (publicKeyFormat !== 'NIST_PQC' || !isPq) {
				throw grpcError(INVALID_ARGUMENT, `INVALID_ARGUMENT: unsupported format`);
			}
			return [
				{
					algorithm,
					pem: '',
					publicKeyFormat,
					publicKey: { data: rawMlDsaPublicKey(publicKey) },
				},
			];
		},
	);

	const asymmetricSign: FakeKms['asymmetricSign'] = vi.fn(
		async ({ data }: { name: string; data?: Uint8Array }): Promise<[{ signature: Buffer }]> => {
			if (!data) throw grpcError(INVALID_ARGUMENT, 'INVALID_ARGUMENT: data is required');
			const signature = isPq
				? sign(null, data, privateKey)
				: sign('sha256', data, { key: privateKey, dsaEncoding: 'der' });
			return [{ signature }];
		},
	);

	return {
		client: { getPublicKey, asymmetricSign, cryptoKeyVersionPath: vi.fn() },
		getPublicKey,
		asymmetricSign,
		rawPublicKey: () => (isPq ? rawMlDsaPublicKey(publicKey) : undefined),
	};
}

function rawMlDsaPublicKey(key: KeyObject) {
	return Buffer.from((key.export({ format: 'jwk' }) as { pub: string }).pub, 'base64url');
}
