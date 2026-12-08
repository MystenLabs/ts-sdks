// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

// Per-underlying fee schedules (Predict Version 6): the fee terms new markets on one underlying
// snapshot at creation, and the mint incentive rate their fills reserve at. The chain keeps an
// underlying's schedule in two dynamic fields on `ProtocolConfig` and exposes no getter for
// them, so this reads the fields themselves.

import { bcs } from '@mysten/sui/bcs';
import type { SuiClientTypes } from '@mysten/sui/client';
import * as protocolConfig from '../../contracts/deepbook_predict/protocol_config.js';
import { PredictInputError } from '../errors.js';
import type { ReadClient } from './inspect.js';

/** The fee terms one schedule sets, 1e9-scaled except the window. */
export interface FeeScheduleTerms {
	baseFee: bigint;
	minFee: bigint;
	expiryFeeWindowMs: bigint;
	expiryFeeMaxMultiplier: bigint;
	feeIncentiveSubsidyRate: bigint;
	minEntryProbability: bigint;
	maxEntryProbability: bigint;
	/**
	 * Flat `[low, high, multiplier]` triples, as `set_template_fee_bands` takes them: a trade whose
	 * contract price is in `[low, high)` pays its trading fee times the multiplier. Empty for none.
	 */
	feeBands: bigint[];
}

/** The fee terms new markets on one underlying get, and where they come from. */
export interface UnderlyingFeeSchedule extends FeeScheduleTerms {
	propbookUnderlyingId: number;
	/**
	 * `'underlying'`: the underlying's own schedule (`set_underlying_fees`). `'template'`: it has
	 * none, so new markets take the global template and fee bands, and mints the global rate.
	 */
	source: 'underlying' | 'template';
}

// The chain's rate while the admin has never set the global one
// (`config_constants::default_fee_incentive_subsidy_rate`).
const DEFAULT_FEE_INCENTIVE_SUBSIDY_RATE = 200_000_000n;
// `UnderlyingFeesKey`'s value: `[base, min, window, multiplier, subsidy, min entry, max entry]`,
// append-only, so a later version may add entries after these.
const UNDERLYING_FEES_LEN = 7;
const U64S = bcs.vector(bcs.u64());

/**
 * The terms `UnderlyingFeesKey`'s positional value and its fee bands set. Throws on a vector
 * shorter than the documented layout.
 */
export function feeScheduleTerms(
	fees: readonly (bigint | string | number)[],
	feeBands: readonly (bigint | string | number)[],
): FeeScheduleTerms {
	if (fees.length < UNDERLYING_FEES_LEN) {
		throw new PredictInputError(
			`an underlying fee schedule has ${UNDERLYING_FEES_LEN} entries, found ${fees.length}`,
		);
	}
	const f = fees.map(BigInt);
	return {
		baseFee: f[0],
		minFee: f[1],
		expiryFeeWindowMs: f[2],
		expiryFeeMaxMultiplier: f[3],
		feeIncentiveSubsidyRate: f[4],
		minEntryProbability: f[5],
		maxEntryProbability: f[6],
		feeBands: feeBands.map(BigInt),
	};
}

// `ProtocolConfig`'s dynamic fields by key struct name (`UnderlyingFeesKey`, `FeeBandsKey`, …),
// each with its key's BCS and its value's. Matched by module and name: only Predict can add a
// field under its own object, whichever of its versions defined the key.
async function protocolConfigFields(
	client: ReadClient,
	protocolConfigId: string,
): Promise<{ key: string; name: Uint8Array; value: Uint8Array }[]> {
	const out: { key: string; name: Uint8Array; value: Uint8Array }[] = [];
	let cursor: string | null = null;
	do {
		const page: SuiClientTypes.ListDynamicFieldsResponse<{ value: true }> =
			await client.core.listDynamicFields({
				parentId: protocolConfigId,
				cursor,
				include: { value: true },
			});
		for (const f of page.dynamicFields) {
			const [, module, key] = f.name.type.split('::');
			if (module !== 'protocol_config' || !key) continue;
			out.push({ key, name: f.name.bcs, value: f.value.bcs });
		}
		cursor = page.hasNextPage ? page.cursor : null;
	} while (cursor);
	return out;
}

/**
 * The fee terms new markets on `propbookUnderlyingId` snapshot at creation and the rate their
 * mints are subsidized at: the underlying's own schedule, else the global template, global fee
 * bands and global rate. A market already created keeps its own snapshot: read it with
 * `read.feePolicy(market)`. Before Version 6 no underlying has a schedule, so this reads the
 * template. One object read plus a listing of `ProtocolConfig`'s dynamic fields.
 */
export async function underlyingFeeSchedule(
	client: ReadClient,
	protocolConfigId: string,
	propbookUnderlyingId: number,
): Promise<UnderlyingFeeSchedule> {
	const [{ object }, fields] = await Promise.all([
		client.core.getObject({ objectId: protocolConfigId, include: { content: true } }),
		protocolConfigFields(client, protocolConfigId),
	]);
	const own = (key: string) =>
		fields.find((f) => f.key === key && bcs.u32().parse(f.name) === propbookUnderlyingId);
	const ownFees = own('UnderlyingFeesKey');
	if (ownFees) {
		// The bands field exists exactly when the fees field does. An empty one means no bands:
		// it does not fall back to the global bands.
		const ownBands = own('UnderlyingFeeBandsKey');
		return {
			propbookUnderlyingId,
			source: 'underlying',
			...feeScheduleTerms(U64S.parse(ownFees.value), ownBands ? U64S.parse(ownBands.value) : []),
		};
	}
	if (!object.content) throw new Error(`ProtocolConfig ${protocolConfigId} returned no content`);
	const template = protocolConfig.ProtocolConfig.parse(
		object.content,
	).strike_exposure_template_config;
	const global = (key: string) => fields.find((f) => f.key === key);
	const rate = global('FeeIncentiveSubsidyRateKey');
	const bands = global('FeeBandsKey');
	return {
		propbookUnderlyingId,
		source: 'template',
		baseFee: BigInt(template.base_fee),
		minFee: BigInt(template.min_fee),
		expiryFeeWindowMs: BigInt(template.expiry_fee_window_ms),
		expiryFeeMaxMultiplier: BigInt(template.expiry_fee_max_multiplier),
		feeIncentiveSubsidyRate: rate
			? BigInt(bcs.u64().parse(rate.value))
			: DEFAULT_FEE_INCENTIVE_SUBSIDY_RATE,
		minEntryProbability: BigInt(template.min_entry_probability),
		maxEntryProbability: BigInt(template.max_entry_probability),
		feeBands: bands ? U64S.parse(bands.value).map(BigInt) : [],
	};
}
