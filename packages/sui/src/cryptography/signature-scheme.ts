// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

export const SIGNATURE_SCHEME_TO_FLAG = {
	ED25519: 0x00,
	Secp256k1: 0x01,
	Secp256r1: 0x02,
	MultiSig: 0x03,
	ZkLogin: 0x05,
	Passkey: 0x06,
	MLDSA65: 0x07,
	ZkLoginV2: 0x08,
	Secp384r1: 0x09,
} as const;

export const SIGNATURE_SCHEME_TO_SIZE = {
	ED25519: 32,
	Secp256k1: 33,
	Secp256r1: 33,
	Passkey: 33,
	MLDSA65: 1952,
	Secp384r1: 49,
};

export const SIGNATURE_FLAG_TO_SCHEME = {
	0x00: 'ED25519',
	0x01: 'Secp256k1',
	0x02: 'Secp256r1',
	0x03: 'MultiSig',
	0x05: 'ZkLogin',
	0x06: 'Passkey',
	0x07: 'MLDSA65',
	0x08: 'ZkLoginV2',
	0x09: 'Secp384r1',
} as const;

export type SignatureScheme =
	| 'ED25519'
	| 'Secp256k1'
	| 'Secp256r1'
	| 'MultiSig'
	| 'ZkLogin'
	| 'Passkey'
	| 'MLDSA65'
	| 'ZkLoginV2'
	| 'Secp384r1';

export type SignatureFlag = keyof typeof SIGNATURE_FLAG_TO_SCHEME;
