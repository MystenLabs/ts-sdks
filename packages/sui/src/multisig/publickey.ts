// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { fromBase64, toBase64 } from '@mysten/bcs';
import { blake2b } from '@noble/hashes/blake2.js';
import { bytesToHex } from '@noble/hashes/utils.js';

import { bcs } from '../bcs/index.js';
import type { Signer } from '../cryptography/keypair.js';
import { bytesEqual, PublicKey } from '../cryptography/publickey.js';
import {
	SIGNATURE_FLAG_TO_SCHEME,
	SIGNATURE_SCHEME_TO_FLAG,
} from '../cryptography/signature-scheme.js';
import type { SignatureFlag, SignatureScheme } from '../cryptography/signature-scheme.js';
import { parseSerializedSignature } from '../cryptography/signature.js';
import { normalizeSuiAddress } from '../utils/sui-types.js';
import { publicKeyFromRawBytes } from '../verify/index.js';
import { toZkLoginPublicIdentifier } from '../zklogin/v1/publickey.js';
import { MultiSigSigner } from './signer.js';
import type { ClientWithCoreApi } from '../client/core.js';

type CompressedSignature =
	| { ED25519: Uint8Array }
	| { Secp256k1: Uint8Array }
	| { Secp256r1: Uint8Array }
	| { ZkLogin: Uint8Array }
	| { Passkey: Uint8Array }
	| { MLDSA65: Uint8Array }
	| { Secp384r1: Uint8Array };

type PublicKeyEnum =
	| { ED25519: Uint8Array }
	| { Secp256k1: Uint8Array }
	| { Secp256r1: Uint8Array }
	| { ZkLogin: Uint8Array }
	| { Passkey: Uint8Array }
	| { MLDSA65: Uint8Array }
	| { Secp384r1: Uint8Array };

type PubkeyEnumWeightPair = {
	pubKey: PublicKeyEnum;
	weight: number;
};

type MultiSigPublicKeyStruct = {
	pkMap: PubkeyEnumWeightPair[];
	threshold: number;
};

export type MultiSigStruct = {
	sigs: CompressedSignature[];
	bitmap: number;
	multisigPk: MultiSigPublicKeyStruct;
};

/** A `MultiSigStruct` returned by `parseSerializedSignature`, with the pre-3.0 field names. */
export type ParsedMultiSigStruct = MultiSigStruct & {
	multisigPk: ParsedMultiSigPublicKeyStruct;
	/** @deprecated Use `multisigPk` */
	multisig_pk: ParsedMultiSigPublicKeyStruct;
};

type ParsedMultiSigPublicKeyStruct = MultiSigPublicKeyStruct & {
	/** @deprecated Use `pkMap` */
	pk_map: PubkeyEnumWeightPair[];
};

type ParsedPartialMultiSigSignature = {
	signatureScheme: SignatureScheme;
	signature: Uint8Array;
	publicKey: PublicKey;
	weight: number;
};

export const MAX_SIGNER_IN_MULTISIG = 10;
export const MIN_SIGNER_IN_MULTISIG = 1;
/**
 * A MultiSig public key
 */
export class MultiSigPublicKey extends PublicKey {
	private rawBytes: Uint8Array<ArrayBuffer>;
	private multisigPublicKey: MultiSigPublicKeyStruct;
	private publicKeys: {
		weight: number;
		publicKey: PublicKey;
	}[];
	#options: { client?: ClientWithCoreApi };
	/**
	 * Create a new MultiSigPublicKey object
	 */
	constructor(
		/**
		 *  MultiSig public key as buffer or base-64 encoded string
		 */
		value: string | Uint8Array | MultiSigPublicKeyStruct,
		options: { client?: ClientWithCoreApi } = {},
	) {
		super();

		this.#options = options;

		if (typeof value === 'string') {
			this.rawBytes = fromBase64(value);

			this.multisigPublicKey = bcs.MultiSigPublicKey.parse(this.rawBytes);
		} else if (value instanceof Uint8Array) {
			this.rawBytes = value as Uint8Array<ArrayBuffer>;
			this.multisigPublicKey = bcs.MultiSigPublicKey.parse(this.rawBytes);
		} else {
			this.multisigPublicKey = value;
			this.rawBytes = bcs.MultiSigPublicKey.serialize(value).toBytes();
		}
		if (this.multisigPublicKey.threshold < 1) {
			throw new Error('Invalid threshold');
		}

		const seenPublicKeys = new Set<string>();

		this.publicKeys = this.multisigPublicKey.pkMap.map(({ pubKey, weight }) => {
			const [scheme, bytes] = Object.entries(pubKey).filter(([name]) => name !== '$kind')[0] as [
				SignatureScheme,
				Uint8Array,
			];
			const publicKeyStr = Uint8Array.from(bytes).toString();

			if (seenPublicKeys.has(publicKeyStr)) {
				throw new Error(`Multisig does not support duplicate public keys`);
			}
			seenPublicKeys.add(publicKeyStr);

			if (weight < 1) {
				throw new Error(`Invalid weight`);
			}

			return {
				publicKey: publicKeyFromRawBytes(scheme, Uint8Array.from(bytes), options),
				weight,
			};
		});

		const totalWeight = this.publicKeys.reduce((sum, { weight }) => sum + weight, 0);

		if (this.multisigPublicKey.threshold > totalWeight) {
			throw new Error(`Unreachable threshold`);
		}

		if (this.publicKeys.length > MAX_SIGNER_IN_MULTISIG) {
			throw new Error(`Max number of signers in a multisig is ${MAX_SIGNER_IN_MULTISIG}`);
		}

		if (this.publicKeys.length < MIN_SIGNER_IN_MULTISIG) {
			throw new Error(`Min number of signers in a multisig is ${MIN_SIGNER_IN_MULTISIG}`);
		}
	}
	/**
	 * 	A static method to create a new MultiSig publickey instance from a set of public keys and their associated weights pairs and threshold.
	 */

	static fromPublicKeys({
		threshold,
		publicKeys,
		client,
	}: {
		threshold: number;
		publicKeys: { publicKey: PublicKey; weight: number }[];
		/** Client used to verify zkLogin member signatures */
		client?: ClientWithCoreApi;
	}) {
		return new MultiSigPublicKey(
			{
				pkMap: publicKeys.map(({ publicKey, weight }) => {
					const scheme = SIGNATURE_FLAG_TO_SCHEME[publicKey.flag() as SignatureFlag];
					if (scheme === 'ZkLoginV2') {
						throw new Error('MultiSig does not support zkLogin v2 members');
					}

					return {
						pubKey: { [scheme]: publicKey.toRawBytes() } as PublicKeyEnum,
						weight,
					};
				}),
				threshold,
			},
			{ client },
		);
	}

	/**
	 * Checks if two MultiSig public keys are equal
	 */
	override equals(publicKey: MultiSigPublicKey): boolean {
		return super.equals(publicKey);
	}

	/**
	 * Return the byte array representation of the MultiSig public key
	 */
	toRawBytes(): Uint8Array<ArrayBuffer> {
		return this.rawBytes;
	}

	getPublicKeys() {
		return this.publicKeys;
	}

	getThreshold() {
		return this.multisigPublicKey.threshold;
	}

	getSigner(...signers: [signer: Signer]) {
		return new MultiSigSigner(this, signers);
	}

	/**
	 * Return the Sui address associated with this MultiSig public key
	 */
	override toSuiAddress(): string {
		const suiBytes = this.publicKeys.map(({ publicKey }) => publicKey.toSuiBytes());
		// 1 flag byte + 2 threshold bytes (u16) + per member: flagged public key + 1 weight byte (u8)
		const length = 3 + suiBytes.reduce((sum, bytes) => sum + bytes.length + 1, 0);
		const tmp = new Uint8Array(length);
		tmp.set([SIGNATURE_SCHEME_TO_FLAG['MultiSig']]);

		tmp.set(bcs.u16().serialize(this.multisigPublicKey.threshold).toBytes(), 1);
		// The initial value 3 ensures that following data will be after the flag byte and threshold bytes
		let i = 3;
		for (const [j, { weight }] of this.publicKeys.entries()) {
			const bytes = suiBytes[j];
			tmp.set(bytes, i);
			i += bytes.length;
			tmp.set([weight], i++);
		}
		return normalizeSuiAddress(bytesToHex(blake2b(tmp, { dkLen: 32 })));
	}

	/**
	 * Return the Sui address associated with this MultiSig public key
	 */
	flag(): number {
		return SIGNATURE_SCHEME_TO_FLAG['MultiSig'];
	}

	/**
	 * Verifies that the signature is valid for the provided message
	 */
	async verify(message: Uint8Array, multisigSignature: string): Promise<boolean> {
		return this.#verifyMembers(multisigSignature, (publicKey, signature) =>
			publicKey.verify(message, signature),
		);
	}

	/**
	 * Verifies that the signature is valid for the provided PersonalMessage
	 */
	override verifyPersonalMessage(message: Uint8Array, multisigSignature: string): Promise<boolean> {
		// Each member verifies with its own intent-aware method, so members that cannot verify a
		// raw digest (zkLogin, which is verified through the client) still work.
		return this.#verifyMembers(multisigSignature, (publicKey, signature) =>
			publicKey.verifyPersonalMessage(message, signature),
		);
	}

	/**
	 * Verifies that the signature is valid for the provided Transaction
	 */
	override verifyTransaction(transaction: Uint8Array, multisigSignature: string): Promise<boolean> {
		return this.#verifyMembers(multisigSignature, (publicKey, signature) =>
			publicKey.verifyTransaction(transaction, signature),
		);
	}

	async #verifyMembers(
		multisigSignature: string,
		verifyMember: (publicKey: PublicKey, signature: Uint8Array) => Promise<boolean>,
	): Promise<boolean> {
		// Multisig verification only supports serialized signature
		const parsed = parseSerializedSignature(multisigSignature);

		if (parsed.signatureScheme !== 'MultiSig') {
			throw new Error('Invalid signature scheme');
		}

		const { multisig } = parsed;

		let signatureWeight = 0;

		if (
			!bytesEqual(
				bcs.MultiSigPublicKey.serialize(this.multisigPublicKey).toBytes(),
				bcs.MultiSigPublicKey.serialize(multisig.multisigPk).toBytes(),
			)
		) {
			return false;
		}

		for (const { publicKey, weight, signature } of parsePartialSignatures(
			multisig,
			this.#options,
		)) {
			if (!(await verifyMember(publicKey, signature))) {
				return false;
			}

			signatureWeight += weight;
		}

		return signatureWeight >= this.multisigPublicKey.threshold;
	}

	/**
	 * Combines multiple partial signatures into a single multisig, ensuring that each public key signs only once
	 * and that all the public keys involved are known and valid, and then serializes multisig into the standard format
	 */
	combinePartialSignatures(signatures: string[]): string {
		if (signatures.length > MAX_SIGNER_IN_MULTISIG) {
			throw new Error(`Max number of signatures in a multisig is ${MAX_SIGNER_IN_MULTISIG}`);
		}

		let bitmap = 0;
		const compressedSignatures: CompressedSignature[] = new Array(signatures.length);

		for (let i = 0; i < signatures.length; i++) {
			const parsed = parseSerializedSignature(signatures[i]);
			if (parsed.signatureScheme === 'MultiSig') {
				throw new Error('MultiSig is not supported inside MultiSig');
			}

			let publicKey;
			if (parsed.signatureScheme === 'ZkLogin') {
				publicKey = toZkLoginPublicIdentifier(parsed.zkLogin?.addressSeed, parsed.zkLogin?.iss, {
					legacyAddress: false,
				}).toRawBytes();
			} else {
				publicKey = parsed.publicKey;
			}

			compressedSignatures[i] = {
				[parsed.signatureScheme]: parsed.signature,
			} as CompressedSignature;

			let publicKeyIndex;
			for (let j = 0; j < this.publicKeys.length; j++) {
				if (bytesEqual(publicKey, this.publicKeys[j].publicKey.toRawBytes())) {
					if (bitmap & (1 << j)) {
						throw new Error('Received multiple signatures from the same public key');
					}

					publicKeyIndex = j;
					break;
				}
			}

			if (publicKeyIndex === undefined) {
				throw new Error('Received signature from unknown public key');
			}

			bitmap |= 1 << publicKeyIndex;
		}

		const multisig: MultiSigStruct = {
			sigs: compressedSignatures,
			bitmap,
			multisigPk: this.multisigPublicKey,
		};
		// Ten ML-DSA-65 members are ~53 KB of signatures and public keys.
		const bytes = bcs.MultiSig.serialize(multisig, { maxSize: 65536 }).toBytes();
		const tmp = new Uint8Array(bytes.length + 1);
		tmp.set([SIGNATURE_SCHEME_TO_FLAG['MultiSig']]);
		tmp.set(bytes, 1);
		return toBase64(tmp);
	}
}

/**
 * Parse multisig structure into an array of individual signatures: signature scheme, the actual individual signature, public key and its weight.
 */
export function parsePartialSignatures(
	multisig: MultiSigStruct,
	options: { client?: ClientWithCoreApi } = {},
): ParsedPartialMultiSigSignature[] {
	const res: ParsedPartialMultiSigSignature[] = new Array(multisig.sigs.length);
	for (let i = 0; i < multisig.sigs.length; i++) {
		const [signatureScheme, signature] = Object.entries(multisig.sigs[i]).filter(
			([name]) => name !== '$kind',
		)[0] as [SignatureScheme, Uint8Array];
		const pkIndex = asIndices(multisig.bitmap).at(i)!;
		const pair = multisig.multisigPk.pkMap[pkIndex];
		const pkBytes = Uint8Array.from(Object.values(pair.pubKey)[0]);

		if (signatureScheme === 'MultiSig') {
			throw new Error('MultiSig is not supported inside MultiSig');
		}

		const publicKey = publicKeyFromRawBytes(signatureScheme, pkBytes, options);

		res[i] = {
			signatureScheme,
			signature: Uint8Array.from(signature),
			publicKey: publicKey,
			weight: pair.weight,
		};
	}
	return res;
}

function asIndices(bitmap: number): Uint8Array {
	if (bitmap < 0 || bitmap > 1024) {
		throw new Error('Invalid bitmap');
	}
	const res: number[] = [];
	for (let i = 0; i < 10; i++) {
		if ((bitmap & (1 << i)) !== 0) {
			res.push(i);
		}
	}
	return Uint8Array.from(res);
}
