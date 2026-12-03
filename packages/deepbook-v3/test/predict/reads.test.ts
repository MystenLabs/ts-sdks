// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0
import { bcs } from '@mysten/sui/bcs';
import { Transaction } from '@mysten/sui/transactions';
import { normalizeSuiAddress } from '@mysten/sui/utils';
import { describe, expect, test } from 'vitest';
import { TESTNET_CONFIG as cfg } from '../../src/predict/config/index.js';
import { toGeneratedConfig } from '../../src/predict/config/generated.js';
import { PredictMoveError } from '../../src/predict/errors.js';
import { accountBalance, hasPosition } from '../../src/predict/reads/balances.js';
import type { ReadClient } from '../../src/predict/reads/inspect.js';
import { inspectReturns } from '../../src/predict/reads/inspect.js';
import {
	activeMarketIds,
	rangePrices,
	currentNav,
	expiryMarketId,
	marketState,
	marketStates,
	referenceTick,
	settlementPrice,
} from '../../src/predict/reads/markets.js';
import {
	parseOptionalId,
	parseOptionalU64,
	parseU64LE,
	parseVectorOfIds,
} from '../../src/predict/reads/parse.js';
import { poolStats } from '../../src/predict/reads/pool.js';
import { POS_INF_TICK } from '../../src/predict/ticks.js';

// Account calls target the latest account package (a PTB can't call one older than Predict links);
// event and struct types keep the original `cfg.packages.account`.
const ACCOUNT_CALLS = cfg.packages.accountLatest ?? cfg.packages.account;

// The moveCall targets in the order the read built its PTB.
function targets(tx: Transaction): string[] {
	return tx
		.getData()
		.commands.flatMap((c) =>
			'MoveCall' in c && c.MoveCall
				? [`${c.MoveCall.package}::${c.MoveCall.module}::${c.MoveCall.function}`]
				: [],
		);
}

// A mock ReadClient: returns a canned SimulateTransactionResult-shaped value and
// captures the Transaction it was called with, plus the options. Result shape per
// node_modules/@mysten/sui/dist/client/types.d.mts:309-348 (commandResults[].returnValues[].bcs).
function mockClient(
	commandReturns: Uint8Array[][],
	kind: 'Transaction' | 'FailedTransaction' = 'Transaction',
) {
	const captured: { tx?: Transaction; opts?: Record<string, unknown> } = {};
	const client = {
		core: {
			async simulateTransaction(opts: { transaction: Transaction } & Record<string, unknown>) {
				captured.tx = opts.transaction;
				captured.opts = opts;
				return {
					$kind: kind,
					Transaction: {},
					FailedTransaction: {},
					commandResults: commandReturns.map((rvs) => ({
						returnValues: rvs.map((b) => ({ bcs: b })),
						mutatedReferences: [],
					})),
				};
			},
		},
	} as unknown as ReadClient;
	return { client, captured };
}

const config = toGeneratedConfig(cfg);
const BTC = cfg.underlyings.BTC;

const ADDR_A = normalizeSuiAddress('0x1');
const ADDR_B = normalizeSuiAddress('0xabc');

describe('parsers (pure, round-trip via bcs)', () => {
	test('parseU64LE round-trips a bcs u64', () => {
		expect(parseU64LE(bcs.u64().serialize(42n).toBytes())).toBe(42n);
		expect(parseU64LE(bcs.u64().serialize(0n).toBytes())).toBe(0n);
		const big = (1n << 64n) - 1n;
		expect(parseU64LE(bcs.u64().serialize(big).toBytes())).toBe(big);
	});

	test('parseVectorOfIds round-trips a bcs vector<address>', () => {
		expect(parseVectorOfIds(bcs.vector(bcs.Address).serialize([]).toBytes())).toEqual([]);
		expect(parseVectorOfIds(bcs.vector(bcs.Address).serialize([ADDR_A, ADDR_B]).toBytes())).toEqual(
			[ADDR_A, ADDR_B],
		);
	});

	test('parseOptionalU64 handles Some and None via bcs.option(bcs.u64())', () => {
		expect(parseOptionalU64(bcs.option(bcs.u64()).serialize(7n).toBytes())).toBe(7n);
		expect(parseOptionalU64(bcs.option(bcs.u64()).serialize(null).toBytes())).toBeNull();
	});

	test('parseOptionalId handles Some and None via bcs.option(bcs.Address)', () => {
		expect(parseOptionalId(bcs.option(bcs.Address).serialize(ADDR_B).toBytes())).toBe(ADDR_B);
		expect(parseOptionalId(bcs.option(bcs.Address).serialize(null).toBytes())).toBeNull();
	});
});

describe('inspectReturns (the network seam)', () => {
	test('sets sender, checksEnabled:false, include.commandResults; returns per-command bcs', async () => {
		const { client, captured } = mockClient([
			[bcs.u64().serialize(5n).toBytes()],
			[bcs.u64().serialize(6n).toBytes()],
		]);
		const tx = new Transaction();
		const out = await inspectReturns(client, tx);
		expect(captured.opts?.checksEnabled).toBe(false);
		expect(
			(captured.opts?.include as { commandResults?: boolean } | undefined)?.commandResults,
		).toBe(true);
		expect(captured.tx?.getData().sender).toBe(normalizeSuiAddress('0x0'));
		expect(out).toHaveLength(2);
		expect(parseU64LE(out[0][0])).toBe(5n);
		expect(parseU64LE(out[1][0])).toBe(6n);
	});

	test('honors an explicit sender', async () => {
		const { client, captured } = mockClient([[bcs.u64().serialize(1n).toBytes()]]);
		await inspectReturns(client, new Transaction(), ADDR_B);
		expect(captured.tx?.getData().sender).toBe(ADDR_B);
	});

	test('throws on FailedTransaction (abort)', async () => {
		const { client } = mockClient([], 'FailedTransaction');
		await expect(inspectReturns(client, new Transaction())).rejects.toThrow();
	});
});

describe('markets reads', () => {
	test('activeMarketIds: plp::active_expiry_markets(vault), parses vector<ID>', async () => {
		const { client, captured } = mockClient([
			[bcs.vector(bcs.Address).serialize([ADDR_A, ADDR_B]).toBytes()],
		]);
		const ids = await activeMarketIds(client, config);
		expect(targets(captured.tx!)).toEqual([`${cfg.packages.predict}::plp::active_expiry_markets`]);
		expect(ids).toEqual([ADDR_A, ADDR_B]);
	});

	test('expiryMarketId: registry::expiry_market_id, Some → id', async () => {
		const { client, captured } = mockClient([
			[bcs.option(bcs.Address).serialize(ADDR_B).toBytes()],
		]);
		const id = await expiryMarketId(client, config, BTC, 1_700_000_000_000n);
		expect(targets(captured.tx!)).toEqual([`${cfg.packages.predict}::registry::expiry_market_id`]);
		expect(id).toBe(ADDR_B);
	});

	test('expiryMarketId: None → null', async () => {
		const { client } = mockClient([[bcs.option(bcs.Address).serialize(null).toBytes()]]);
		expect(await expiryMarketId(client, config, BTC, 1n)).toBeNull();
	});

	test('marketState: one PTB with 6 reads, dispatched per command index', async () => {
		const { client, captured } = mockClient([
			[bcs.u64().serialize(1_700_000_000_000n).toBytes()], // expiry
			[bcs.u64().serialize(10_000_000n).toBytes()], // tick_size
			[bcs.u64().serialize(1_000_000_000n).toBytes()], // admission_tick_size ($1)
			[bcs.bool().serialize(true).toBytes()], // mint_paused
			[bcs.option(bcs.u64()).serialize(10_500_000n).toBytes()], // reference_tick
			[bcs.u32().serialize(1).toBytes()], // propbook_underlying_id
		]);
		const s = await marketState(client, config, '0xdeadbeef');
		expect(targets(captured.tx!)).toEqual([
			`${cfg.packages.predict}::expiry_market::expiry`,
			`${cfg.packages.predict}::expiry_market::tick_size`,
			`${cfg.packages.predict}::expiry_market::admission_tick_size`,
			`${cfg.packages.predict}::expiry_market::mint_paused`,
			`${cfg.packages.predict}::expiry_market::reference_tick`,
			`${cfg.packages.predict}::expiry_market::propbook_underlying_id`,
		]);
		expect(s).toEqual({
			expiryMs: 1_700_000_000_000n,
			tickSizeRaw: 10_000_000n,
			admissionTickSizeRaw: 1_000_000_000n,
			mintPaused: true,
			referenceTickRaw: 10_500_000n,
			propbookUnderlyingId: 1,
		});
	});

	test('rangePrices: one pricer, three Strike codecs, both sides read', async () => {
		// Command layout the migrated read emits: load_live_pricer, then three
		// range_codec::strike_from_tick (finite strike, +inf, -inf), then two
		// pricing::range_price, then the two pricing::probability reductions.
		// `range_price` returns a `RangePrice` struct, so the u64 the caller wants is the
		// probability() output: UP = commands[len-2], DOWN = commands[len-1].
		const { client, captured } = mockClient([
			[new Uint8Array(0)], // 0: load_live_pricer (&Pricer reference, unused)
			[new Uint8Array(0)], // 1: strike_from_tick — finite strike
			[new Uint8Array(0)], // 2: strike_from_tick — +inf sentinel
			[new Uint8Array(0)], // 3: strike_from_tick — -inf sentinel
			[new Uint8Array(0)], // 4: range_price UP (RangePrice struct, not parsed here)
			[new Uint8Array(0)], // 5: range_price DOWN (RangePrice struct, not parsed here)
			[bcs.u64().serialize(340_000_000n).toBytes()], // 6: probability UP
			[bcs.u64().serialize(660_000_000n).toBytes()], // 7: probability DOWN
		]);
		const feeds = {
			pythFeed: cfg.underlyings.BTC.pythFeed,
			blockScholesValueStore: cfg.underlyings.BTC.blockScholesValueStore,
			blockScholesSviStore: cfg.underlyings.BTC.blockScholesSviStore,
		};
		const strikeRaw = 105_000_000_000_000n;
		const tickSizeRaw = 10_000_000n;
		const r = await rangePrices(client, config, ADDR_A, feeds, strikeRaw, tickSizeRaw);
		expect(r).toEqual({ upRaw: 340_000_000n, downRaw: 660_000_000n });
		expect(targets(captured.tx!)).toEqual([
			`${cfg.packages.predict}::expiry_market::load_live_pricer`,
			`${cfg.packages.predict}::range_codec::strike_from_tick`,
			`${cfg.packages.predict}::range_codec::strike_from_tick`,
			`${cfg.packages.predict}::range_codec::strike_from_tick`,
			`${cfg.packages.predict}::pricing::range_price`,
			`${cfg.packages.predict}::pricing::range_price`,
			`${cfg.packages.predict}::pricing::probability`,
			`${cfg.packages.predict}::pricing::probability`,
		]);
		// Each Strike is strike_from_tick(tick, tickSize): the finite boundary tick is
		// strikeRaw / tickSizeRaw, and the open ends are the POS_INF_TICK (+inf) and 0
		// (-inf) sentinels — no raw u64::MAX / 0 price bounds anymore.
		const pure = captured
			.tx!.getData()
			.inputs.filter((i) => 'Pure' in i && i.Pure)
			.map((i) => (i as { Pure: { bytes: string } }).Pure.bytes);
		const b64u64 = (v: bigint) => Buffer.from(bcs.u64().serialize(v).toBytes()).toString('base64');
		expect(pure).toContain(b64u64(strikeRaw / tickSizeRaw)); // finite strike tick
		expect(pure).toContain(b64u64(POS_INF_TICK)); // +inf sentinel tick
		expect(pure).toContain(b64u64(0n)); // -inf sentinel tick
		expect(pure).toContain(b64u64(tickSizeRaw)); // tick size fed to strike_from_tick
	});

	test('referenceTick: Some → tick, None → null', async () => {
		const some = mockClient([[bcs.option(bcs.u64()).serialize(42n).toBytes()]]);
		expect(await referenceTick(some.client, config, '0xdeadbeef')).toBe(42n);
		expect(targets(some.captured.tx!)).toEqual([
			`${cfg.packages.predict}::expiry_market::reference_tick`,
		]);
		const none = mockClient([[bcs.option(bcs.u64()).serialize(null).toBytes()]]);
		expect(await referenceTick(none.client, config, '0xdeadbeef')).toBeNull();
	});

	test('marketStates: batched N markets in one PTB, parsed by index', async () => {
		const { client, captured } = mockClient([
			[bcs.u64().serialize(1_000n).toBytes()], // m0 expiry
			[bcs.u64().serialize(10_000_000n).toBytes()], // m0 tick
			[bcs.u64().serialize(100_000_000n).toBytes()], // m0 admission tick
			[bcs.bool().serialize(false).toBytes()], // m0 paused
			[bcs.option(bcs.u64()).serialize(7n).toBytes()], // m0 reference
			[bcs.u32().serialize(1).toBytes()], // m0 underlying (BTC)
			[bcs.u64().serialize(2_000n).toBytes()], // m1 expiry
			[bcs.u64().serialize(20_000_000n).toBytes()], // m1 tick
			[bcs.u64().serialize(200_000_000n).toBytes()], // m1 admission tick
			[bcs.bool().serialize(true).toBytes()], // m1 paused
			[bcs.option(bcs.u64()).serialize(null).toBytes()], // m1 reference (unset)
			[bcs.u32().serialize(2).toBytes()], // m1 underlying (ETH)
		]);
		const states = await marketStates(client, config, [ADDR_A, ADDR_B]);
		expect(targets(captured.tx!).length).toBe(12);
		expect(states).toEqual([
			{
				expiryMs: 1_000n,
				tickSizeRaw: 10_000_000n,
				admissionTickSizeRaw: 100_000_000n,
				mintPaused: false,
				referenceTickRaw: 7n,
				propbookUnderlyingId: 1,
			},
			{
				expiryMs: 2_000n,
				tickSizeRaw: 20_000_000n,
				admissionTickSizeRaw: 200_000_000n,
				mintPaused: true,
				referenceTickRaw: null,
				propbookUnderlyingId: 2,
			},
		]);
	});

	test('marketStates: empty input → no network call', async () => {
		let called = 0;
		const client = {
			core: {
				simulateTransaction: async () => {
					called++;
					throw new Error('unreachable');
				},
			},
		} as unknown as ReadClient;
		expect(await marketStates(client, config, [])).toEqual([]);
		expect(called).toBe(0);
	});

	test('hasPosition: load_account → has_position, parses bool', async () => {
		const { client, captured } = mockClient([
			[new Uint8Array(0)], // load_account returns a reference — no value needed
			[bcs.bool().serialize(true).toBytes()],
		]);
		const ok = await hasPosition(client, config, ADDR_A, ADDR_B, 7n);
		expect(targets(captured.tx!)).toEqual([
			`${ACCOUNT_CALLS}::account::load_account`,
			`${cfg.packages.predict}::predict_account::has_position`,
		]);
		expect(ok).toBe(true);
	});

	test('settlementPrice: settled market → u64', async () => {
		const { client, captured } = mockClient([[bcs.u64().serialize(65_000_000_000_000n).toBytes()]]);
		const p = await settlementPrice(client, config, '0xdeadbeef');
		expect(targets(captured.tx!)).toEqual([
			`${cfg.packages.predict}::expiry_market::settlement_price`,
		]);
		expect(p).toBe(65_000_000_000_000n);
	});

	test("settlementPrice: unsettled market's option abort → null", async () => {
		// The deployed getter destroy_some()s the stored Option; unsettled markets
		// abort in std::option. The read maps exactly that abort to null.
		const client = {
			core: {
				simulateTransaction: async () => {
					throw new PredictMoveError('option', 262145n, null);
				},
			},
		} as unknown as ReadClient;
		expect(await settlementPrice(client, config, '0xdeadbeef')).toBeNull();
	});

	test('settlementPrice: unrelated aborts propagate', async () => {
		const client = {
			core: {
				simulateTransaction: async () => {
					throw new PredictMoveError('expiry_market', 3n, 'EWrongPythFeed');
				},
			},
		} as unknown as ReadClient;
		await expect(settlementPrice(client, config, '0xdeadbeef')).rejects.toThrow(PredictMoveError);
	});

	test("currentNav: load_live_pricer → current_nav, parses last command's u64", async () => {
		const { client, captured } = mockClient([
			[new Uint8Array([0])], // load_live_pricer's Pricer bytes (opaque here)
			[bcs.u64().serialize(999n).toBytes()], // current_nav
		]);
		const nav = await currentNav(client, config, '0xabc123', BTC);
		expect(targets(captured.tx!)).toEqual([
			`${cfg.packages.predict}::expiry_market::load_live_pricer`,
			`${cfg.packages.predict}::expiry_market::current_nav`,
		]);
		expect(nav).toBe(999n);
	});
});

describe('balances read', () => {
	test("accountBalance: load_account → balance<T>, parses command 1's u64", async () => {
		const { client, captured } = mockClient([
			[], // load_account returns a &Account reference (no bcs return value)
			[bcs.u64().serialize(123_456n).toBytes()], // balance
		]);
		const bal = await accountBalance(client, config, ADDR_A, cfg.quoteCoinType);
		expect(targets(captured.tx!)).toEqual([
			`${ACCOUNT_CALLS}::account::load_account`,
			`${ACCOUNT_CALLS}::account::balance`,
		]);
		expect(bal).toBe(123_456n);
		const balCmd = captured.tx!.getData().commands[1];
		expect('MoveCall' in balCmd && balCmd.MoveCall?.typeArguments).toEqual([cfg.quoteCoinType]);
	});

	test('accountBalance: honors an explicit coin type', async () => {
		const { client, captured } = mockClient([[], [bcs.u64().serialize(1n).toBytes()]]);
		await accountBalance(client, config, ADDR_A, '0x2::sui::SUI');
		const balCmd = captured.tx!.getData().commands[1];
		expect('MoveCall' in balCmd && balCmd.MoveCall?.typeArguments).toEqual(['0x2::sui::SUI']);
	});
});

describe('pool read', () => {
	test('poolStats: one PTB, 4 plp reads, dispatched per command index', async () => {
		const { client, captured } = mockClient([
			[bcs.u64().serialize(1_000n).toBytes()], // plp_total_supply
			[bcs.u64().serialize(2_000n).toBytes()], // idle_balance
			[bcs.u64().serialize(3_000n).toBytes()], // supply_requests_pending
			[bcs.u64().serialize(4_000n).toBytes()], // withdraw_requests_pending
		]);
		const stats = await poolStats(client, config);
		expect(targets(captured.tx!)).toEqual([
			`${cfg.packages.predict}::plp::plp_total_supply`,
			`${cfg.packages.predict}::plp::idle_balance`,
			`${cfg.packages.predict}::plp::supply_requests_pending`,
			`${cfg.packages.predict}::plp::withdraw_requests_pending`,
		]);
		expect(stats).toEqual({
			plpTotalSupply: 1_000n,
			idleBalance: 2_000n,
			supplyRequestsPending: 3_000n,
			withdrawRequestsPending: 4_000n,
		});
	});
});
