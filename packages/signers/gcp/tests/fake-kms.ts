// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0
import { generateKeyPairSync, sign } from 'node:crypto';
import type { KeyObject } from 'node:crypto';

import { vi } from 'vitest';
import type { Mock } from 'vitest';

export type FakeAlgorithm =
	'EC_SIGN_SECP256K1_SHA256' | 'EC_SIGN_P256_SHA256' | 'EC_SIGN_P384_SHA384' | 'PQ_SIGN_ML_DSA_65';

const EC_ALGORITHMS = {
	EC_SIGN_SECP256K1_SHA256: { namedCurve: 'secp256k1', hash: 'sha256' },
	EC_SIGN_P256_SHA256: { namedCurve: 'prime256v1', hash: 'sha256' },
	EC_SIGN_P384_SHA384: { namedCurve: 'secp384r1', hash: 'sha384' },
};

/** Node added ML-DSA to `node:crypto` in 24.7; the package supports older versions. */
export const nodeHasMlDsa = (() => {
	try {
		generateKeyPairSync('ml-dsa-65');
		return true;
	} catch {
		return false;
	}
})();

export interface FakeKms {
	client: {
		getPublicKey: FakeKms['getPublicKey'];
		asymmetricSign: FakeKms['asymmetricSign'];
		cryptoKeyVersionPath: Mock;
	};
	getPublicKey: Mock<(request: { name: string }) => Promise<[{ algorithm: string; pem: string }]>>;
	asymmetricSign: Mock<
		(request: { name: string; data?: Uint8Array }) => Promise<[{ signature: Buffer }]>
	>;
	/** The raw FIPS 204 public key, for ML-DSA keys. */
	rawPublicKey(): Buffer | undefined;
}

/**
 * A stand-in for Cloud KMS that behaves like the live service, signing with Node's OpenSSL so
 * the SDK's own crypto never checks itself:
 * - getPublicKey without a format returns the SubjectPublicKeyInfo as `pem`, for ML-DSA keys too.
 * - asymmetricSign signs `data`: ECDSA over its SHA-256 (SHA-384 for P-384) with a DER
 *   signature, pure ML-DSA with an empty context and a raw FIPS 204 signature.
 */
export function createFakeKms(algorithm: FakeAlgorithm): FakeKms {
	const ec = algorithm === 'PQ_SIGN_ML_DSA_65' ? null : EC_ALGORITHMS[algorithm];
	const { publicKey, privateKey } = ec
		? generateKeyPairSync('ec', { namedCurve: ec.namedCurve })
		: generateKeyPairSync('ml-dsa-65');

	const getPublicKey: FakeKms['getPublicKey'] = vi.fn(async () => [
		{ algorithm, pem: publicKey.export({ format: 'pem', type: 'spki' }) as string },
	]);

	const asymmetricSign: FakeKms['asymmetricSign'] = vi.fn(
		async ({ data }: { name: string; data?: Uint8Array }): Promise<[{ signature: Buffer }]> => {
			if (!data) throw new Error('INVALID_ARGUMENT: data is required');
			const signature = ec
				? sign(ec.hash, data, { key: privateKey, dsaEncoding: 'der' })
				: sign(null, data, privateKey);
			return [{ signature }];
		},
	);

	return {
		client: { getPublicKey, asymmetricSign, cryptoKeyVersionPath: vi.fn() },
		getPublicKey,
		asymmetricSign,
		rawPublicKey: () => (ec ? undefined : rawMlDsaPublicKey(publicKey)),
	};
}

function rawMlDsaPublicKey(key: KeyObject) {
	return Buffer.from((key.export({ format: 'jwk' }) as { pub: string }).pub, 'base64url');
}
