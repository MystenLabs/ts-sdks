// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import type { InferBcsType } from '@mysten/bcs';
import { bcs } from '@mysten/bcs';

const zkLoginInputsV2 = bcs.struct('ZkLoginInputsV2', {
	compressedProof: bcs.bytes(128),
	extIssAscii: bcs.string(),
	headerJson: bcs.string(),
	addressSeedSha256: bcs.bytes(32),
	maxEpoch: bcs.u64(),
});

export type ZkLoginInputsV2 = InferBcsType<typeof zkLoginInputsV2>;

/** The zkp bundle: the proof and the values that it proves. fastcrypto defines this layout. */
export const zkpBundle = bcs.enum('VersionedZkLoginInputs', {
	V2: zkLoginInputsV2,
});

/** The part of a zkLogin v2 signature between the scheme flag and the second signature. */
export const zkLoginSignatureV2Head = bcs.enum('VersionedZkLoginAuthenticator', {
	V2: bcs.struct('ZkLoginSignatureV2Head', {
		zkpBundleBcs: bcs.byteVector(),
		userSignature: bcs.byteVector(),
	}),
});
