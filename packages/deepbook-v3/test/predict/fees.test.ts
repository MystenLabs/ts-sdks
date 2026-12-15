// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0
// Per-underlying fee schedules (Predict Version 6): the schedule read over ProtocolConfig's dynamic
// fields, with the global template, fee bands and rate as the fallback, and the
// `UnderlyingFeesUpdated` decoder.
import { bcs } from '@mysten/sui/bcs';
import { Transaction } from '@mysten/sui/transactions';
import { normalizeSuiAddress } from '@mysten/sui/utils';
import { describe, expect, test } from 'vitest';
import { UnderlyingFeesUpdated } from '../../src/contracts/deepbook_predict/config_events.js';
import { ProtocolConfig } from '../../src/contracts/deepbook_predict/protocol_config.js';
import * as protocolConfigMoveCalls from '../../src/predict/bindings/protocol-config.js';
import { MAINNET_CONFIG, TESTNET_CONFIG } from '../../src/predict/config/index.js';
import { toGeneratedConfig } from '../../src/predict/config/generated.js';
import { decodeUnderlyingFeesUpdates } from '../../src/predict/decode.js';
import { PredictInputError } from '../../src/predict/errors.js';
import { feeScheduleTerms, underlyingFeeSchedule } from '../../src/predict/reads/fees.js';
import type { ReadClient } from '../../src/predict/reads/inspect.js';

const PREDICT_V6 = '0x' + 'a6'.repeat(32);
const PREDICT_V5 = '0x' + 'a5'.repeat(32);
const PROTOCOL_CONFIG = '0x' + 'c0'.repeat(32);
const BTC = 1;
const ETH = 2;

// ETH's rollout schedule: 0.232 base, 0.049 min, a 60 s ramp to 1.5x, a 20% incentive, the
// 25-75c entry band. 1e9-scaled except the window.
const ETH_FEES = [
	232_000_000n,
	49_000_000n,
	60_000n,
	1_500_000_000n,
	200_000_000n,
	250_000_000n,
	750_000_000n,
];
// One band: contract prices in [0.4, 0.6) pay 1.2x the trading fee.
const BANDS = [400_000_000n, 600_000_000n, 1_200_000_000n];

const u64s = (v: bigint[]) => bcs.vector(bcs.u64()).serialize(v).toBytes();

interface Field {
	type: string;
	name: Uint8Array;
	value: Uint8Array;
}
const ownFees = (u: number, v: bigint[]): Field => ({
	type: `${PREDICT_V6}::protocol_config::UnderlyingFeesKey`,
	name: bcs.u32().serialize(u).toBytes(),
	value: u64s(v),
});
const ownBands = (u: number, v: bigint[]): Field => ({
	type: `${PREDICT_V6}::protocol_config::UnderlyingFeeBandsKey`,
	name: bcs.u32().serialize(u).toBytes(),
	value: u64s(v),
});
const globalRate = (rate: bigint): Field => ({
	type: `${PREDICT_V5}::protocol_config::FeeIncentiveSubsidyRateKey`,
	name: new Uint8Array([0]),
	value: bcs.u64().serialize(rate).toBytes(),
});
const globalBands = (v: bigint[]): Field => ({
	type: `${PREDICT_V5}::protocol_config::FeeBandsKey`,
	name: new Uint8Array([0]),
	value: u64s(v),
});

// The template a zero-filled ProtocolConfig carries, with its fee terms set: base 0.5, min 0.1,
// a 60 s ramp to 3x, the 25-75c band.
const zeroConfig = ProtocolConfig.parse(new Uint8Array(4096));
const templateConfig = ProtocolConfig.serialize({
	...zeroConfig,
	strike_exposure_template_config: {
		...zeroConfig.strike_exposure_template_config,
		base_fee: 500_000_000n,
		min_fee: 100_000_000n,
		expiry_fee_window_ms: 60_000n,
		expiry_fee_max_multiplier: 3_000_000_000n,
		min_entry_probability: 250_000_000n,
		max_entry_probability: 750_000_000n,
	},
}).toBytes();

// Serves ProtocolConfig's object and its dynamic fields, two to a page.
function fieldsClient(fields: Field[]) {
	const listed: (string | null)[] = [];
	const client = {
		core: {
			async getObject() {
				return { object: { content: templateConfig } };
			},
			async listDynamicFields(opts: { parentId: string; cursor?: string | null }) {
				expect(opts.parentId).toBe(PROTOCOL_CONFIG);
				listed.push(opts.cursor ?? null);
				const start = opts.cursor ? Number(opts.cursor) : 0;
				const page = fields.slice(start, start + 2);
				return {
					hasNextPage: start + 2 < fields.length,
					cursor: String(start + 2),
					dynamicFields: page.map((f) => ({
						$kind: 'DynamicField',
						fieldId: '0x' + '0f'.repeat(32),
						type: `0x2::dynamic_field::Field<${f.type}, vector<u64>>`,
						name: { type: f.type, bcs: f.name },
						valueType: 'vector<u64>',
						value: { type: 'vector<u64>', bcs: f.value },
					})),
				};
			},
		},
	} as unknown as ReadClient;
	return { client, listed };
}

describe('underlyingFeeSchedule', () => {
	test('an underlying with its own schedule reads it, from every page of fields', async () => {
		// BTC's schedule is listed first, so ETH's sits on the second page.
		const { client, listed } = fieldsClient([
			globalRate(0n),
			ownFees(BTC, [1n, 1n, 1n, 1n, 100_000_000n, 1n, 1n]),
			ownBands(BTC, []),
			ownFees(ETH, ETH_FEES),
			ownBands(ETH, BANDS),
		]);
		expect(await underlyingFeeSchedule(client, PROTOCOL_CONFIG, ETH)).toEqual({
			propbookUnderlyingId: ETH,
			source: 'underlying',
			baseFee: 232_000_000n,
			minFee: 49_000_000n,
			expiryFeeWindowMs: 60_000n,
			expiryFeeMaxMultiplier: 1_500_000_000n,
			feeIncentiveSubsidyRate: 200_000_000n,
			minEntryProbability: 250_000_000n,
			maxEntryProbability: 750_000_000n,
			feeBands: BANDS,
		});
		expect(listed).toEqual([null, '2', '4']);
	});

	test('an own schedule with no bands has none, even when the global template has some', async () => {
		const { client } = fieldsClient([
			globalBands(BANDS),
			ownFees(ETH, ETH_FEES),
			ownBands(ETH, []),
		]);
		const s = await underlyingFeeSchedule(client, PROTOCOL_CONFIG, ETH);
		expect(s.source).toBe('underlying');
		expect(s.feeBands).toEqual([]);
	});

	test('an underlying without one takes the template, the global bands and the global rate', async () => {
		const { client } = fieldsClient([
			ownFees(BTC, [1n, 1n, 1n, 1n, 100_000_000n, 1n, 1n]),
			ownBands(BTC, []),
			globalRate(0n),
			globalBands(BANDS),
		]);
		expect(await underlyingFeeSchedule(client, PROTOCOL_CONFIG, ETH)).toEqual({
			propbookUnderlyingId: ETH,
			source: 'template',
			baseFee: 500_000_000n,
			minFee: 100_000_000n,
			expiryFeeWindowMs: 60_000n,
			expiryFeeMaxMultiplier: 3_000_000_000n,
			feeIncentiveSubsidyRate: 0n,
			minEntryProbability: 250_000_000n,
			maxEntryProbability: 750_000_000n,
			feeBands: BANDS,
		});
	});

	test('a global rate never set reads as the chain default, 20%, and no global bands as none', async () => {
		const { client } = fieldsClient([]);
		const s = await underlyingFeeSchedule(client, PROTOCOL_CONFIG, ETH);
		expect(s.source).toBe('template');
		expect(s.feeIncentiveSubsidyRate).toBe(200_000_000n);
		expect(s.feeBands).toEqual([]);
	});

	test('a schedule shorter than the documented layout is refused', () => {
		expect(() => feeScheduleTerms(ETH_FEES.slice(0, 6), [])).toThrow(PredictInputError);
		// The layout is append-only: entries after the seventh are ignored.
		expect(feeScheduleTerms([...ETH_FEES, 9n], []).maxEntryProbability).toBe(750_000_000n);
	});
});

describe('decodeUnderlyingFeesUpdates', () => {
	const cfg = {
		...TESTNET_CONFIG,
		packages: { ...TESTNET_CONFIG.packages, predictUnderlyingFees: PREDICT_V6 },
	};
	const event = (pkg: string, fees: bigint[], bands: bigint[]) => ({
		eventType: `${pkg}::config_events::UnderlyingFeesUpdated`,
		bcs: UnderlyingFeesUpdated.serialize({
			propbook_underlying_id: ETH,
			fees,
			fee_bands: bands,
			onchain_timestamp_ms: 1_800_000_000_000n,
		}).toBytes(),
	});

	test('decodes a set schedule, and a removal as a null schedule', () => {
		const [set, removed] = decodeUnderlyingFeesUpdates(cfg, {
			events: [event(PREDICT_V6, ETH_FEES, BANDS), event(PREDICT_V6, [], [])],
		});
		expect(set).toEqual({
			propbookUnderlyingId: ETH,
			schedule: {
				baseFee: 232_000_000n,
				minFee: 49_000_000n,
				expiryFeeWindowMs: 60_000n,
				expiryFeeMaxMultiplier: 1_500_000_000n,
				feeIncentiveSubsidyRate: 200_000_000n,
				minEntryProbability: 250_000_000n,
				maxEntryProbability: 750_000_000n,
				feeBands: BANDS,
			},
			onchainTimestampMs: 1_800_000_000_000n,
		});
		expect(removed).toEqual({
			propbookUnderlyingId: ETH,
			schedule: null,
			onchainTimestampMs: 1_800_000_000_000n,
		});
	});

	test('matches the defining package only, and refuses a config without one', () => {
		expect(
			decodeUnderlyingFeesUpdates(cfg, { events: [event(PREDICT_V5, ETH_FEES, BANDS)] }),
		).toEqual([]);
		// A config that records no Version 6 package, as Mainnet's did before it upgraded.
		const unrecorded = {
			...MAINNET_CONFIG,
			packages: { ...MAINNET_CONFIG.packages, predictUnderlyingFees: undefined },
		};
		expect(() =>
			decodeUnderlyingFeesUpdates(unrecorded, { events: [event(PREDICT_V6, ETH_FEES, BANDS)] }),
		).toThrow(PredictInputError);
	});
});

describe('admin builders', () => {
	test('set and remove target protocol_config on the call target, with the cap and the schedule', () => {
		const config = toGeneratedConfig(TESTNET_CONFIG);
		const adminCap = '0x' + 'ad'.repeat(32);
		const tx = new Transaction();
		tx.add(
			protocolConfigMoveCalls.setUnderlyingFees({
				config,
				arguments: {
					AdminCap: adminCap,
					propbookUnderlyingId: ETH,
					baseFee: ETH_FEES[0],
					minFee: ETH_FEES[1],
					expiryFeeWindowMs: ETH_FEES[2],
					expiryFeeMaxMultiplier: ETH_FEES[3],
					feeIncentiveSubsidyRate: ETH_FEES[4],
					minEntryProbability: ETH_FEES[5],
					maxEntryProbability: ETH_FEES[6],
					feeBands: BANDS,
				},
			}),
		);
		tx.add(
			protocolConfigMoveCalls.removeUnderlyingFees({
				config,
				arguments: { AdminCap: adminCap, propbookUnderlyingId: ETH },
			}),
		);
		const data = tx.getData();
		const [set, remove] = data.commands.map((c) => c.MoveCall!);
		for (const [call, fn] of [
			[set, 'set_underlying_fees'],
			[remove, 'remove_underlying_fees'],
		] as const) {
			expect(normalizeSuiAddress(call.package)).toBe(TESTNET_CONFIG.packages.predict);
			expect(call.module).toBe('protocol_config');
			expect(call.function).toBe(fn);
			const [cfgArg, capArg] = call.arguments.map(
				(a) => data.inputs[(a as { Input: number }).Input],
			);
			expect(cfgArg.UnresolvedObject?.objectId).toBe(TESTNET_CONFIG.objects.protocolConfig);
			expect(capArg.UnresolvedObject?.objectId).toBe(adminCap);
		}
		// The config, the cap, the underlying, the seven terms, the bands and the clock.
		expect(set.arguments).toHaveLength(12);
		const bands = data.inputs[(set.arguments[10] as { Input: number }).Input];
		expect(bands.Pure!.bytes).toBe(Buffer.from(u64s(BANDS)).toString('base64'));
		// The config, the cap, the underlying and the clock.
		expect(remove.arguments).toHaveLength(4);
	});
});
