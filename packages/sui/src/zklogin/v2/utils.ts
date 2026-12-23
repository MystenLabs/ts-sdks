// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { toPaddedBigEndianBytes } from '../utils.js';

/** Encodes an integer as `width` big-endian bytes. Throws if the integer does not fit. */
export function toFixedBigEndianBytes(
	value: number | bigint | string,
	width: number,
	label: string,
): Uint8Array {
	// BigInt('') is 0, which would hide a missing value.
	if (typeof value === 'string' && value.trim() === '') {
		throw new Error(`zkLogin ${label} must not be empty`);
	}
	const integer = BigInt(value);
	if (integer < 0n || integer >= 2n ** BigInt(width * 8)) {
		throw new Error(`zkLogin ${label} must be at least 0 and less than 2^${width * 8}`);
	}
	return toPaddedBigEndianBytes(integer, width);
}
