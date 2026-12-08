// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0
import { describe, expect, test } from 'vitest';

import { getAccountConfig } from '../../src/account.js';
import { testnetPackageIds } from '../../src/utils/constants.js';
import { getSessionsConfig, SessionsContract } from '../../src/sessions.js';
import {
	getDeployment,
	getUnits,
	MAINNET_ACCOUNT,
	MAINNET_PREDICT,
	MAINNET_SESSIONS,
	TESTNET_ACCOUNT,
	TESTNET_DEPLOYMENT,
	TESTNET_PREDICT,
	TESTNET_SESSIONS,
} from '../../src/deployments/index.js';

const ADDRESS = /^0x[0-9a-f]{64}$/;

describe('the generated deployment record is well formed', () => {
	test('every id is a full 32-byte address', () => {
		const ids = [
			...Object.values(TESTNET_ACCOUNT),
			...Object.values(TESTNET_SESSIONS),
			...Object.values(TESTNET_PREDICT.packages),
			...Object.values(TESTNET_PREDICT.objects),
		];
		expect(ids.length).toBeGreaterThan(0);
		for (const id of ids) expect(id).toMatch(ADDRESS);
	});

	// `underlyings` is generated per entry rather than from a fixed key list, so it is the
	// part that can grow. An id here that came through as the string 'undefined' would once
	// have compiled and passed everything else.
	test('every underlying carries real feed ids and a numeric propbook id', () => {
		const entries = Object.entries(TESTNET_PREDICT.underlyings);
		expect(entries.length).toBeGreaterThan(0);
		for (const [symbol, u] of entries) {
			expect(u.symbol).toBe(symbol);
			expect(typeof u.propbookUnderlyingId).toBe('number');
			expect(u.pythFeed).toMatch(ADDRESS);
			expect(u.blockScholesValueStore).toMatch(ADDRESS);
			expect(u.blockScholesSviStore).toMatch(ADDRESS);
		}
	});

	test('no field anywhere in the record is the string "undefined"', () => {
		const walk = (v: unknown): string[] =>
			typeof v === 'string'
				? [v]
				: typeof v === 'object' && v !== null
					? Object.values(v).flatMap(walk)
					: [];
		const all = [TESTNET_ACCOUNT, TESTNET_SESSIONS, TESTNET_PREDICT, TESTNET_DEPLOYMENT].flatMap(
			walk,
		);
		expect(all.filter((x) => x.includes('undefined') || x.includes('[object'))).toEqual([]);
	});

	test('coin types are fully qualified, and PLP is not assumed to equal the package id', () => {
		// A Move type tag keeps the ORIGINAL package id across an upgrade while
		// `packages.predict` moves on, so PLP must be shipped, not derived.
		for (const t of Object.values(TESTNET_PREDICT.coinTypes)) {
			expect(t).toMatch(/^0x[0-9a-f]{64}::\w+::\w+$/);
		}
		expect(TESTNET_PREDICT.quoteCoinType).toMatch(/^0x[0-9a-f]{64}::\w+::\w+$/);
	});

	test('scale constants come from the deploy, not from literals', () => {
		// Equality, not `> 0`: a lot size of 1_000_000 passed the whole suite while
		// `#assertLot` rejected every legal order below a $1 payout, before any chain contact.
		expect(TESTNET_PREDICT.units.positionLotSize).toBe(10_000);
		expect(TESTNET_PREDICT.units.fixedPointScale).toBe(1_000_000_000);
		expect(TESTNET_PREDICT.units.quoteCoinDecimals).toBe(6);
	});

	test('it records which deployment it came from', () => {
		expect(TESTNET_DEPLOYMENT.deployment).toBeTruthy();
		expect(TESTNET_DEPLOYMENT.sourceCommit).toMatch(/^[0-9a-f]{40}$/);
		expect(TESTNET_DEPLOYMENT.network).toBe('testnet');
	});
});

describe('slices cannot disagree about the ids they share', () => {
	// This is the drift the record exists to prevent: three subpaths addressing the same
	// `account` package. A partial regeneration or a hand-edit breaks exactly here.
	test('accountPackageId is identical across account, sessions and predict', () => {
		expect(TESTNET_SESSIONS.accountPackageId).toBe(TESTNET_ACCOUNT.accountPackageId);
		expect(TESTNET_PREDICT.packages.account).toBe(TESTNET_ACCOUNT.accountPackageId);
	});

	test('the account call target is identical across account, sessions and predict', () => {
		expect(TESTNET_SESSIONS.accountPackageIdLatest).toBe(TESTNET_ACCOUNT.accountPackageIdLatest);
		expect(TESTNET_PREDICT.packages.accountLatest).toBe(TESTNET_ACCOUNT.accountPackageIdLatest);
	});

	test('accountRegistry is identical across account, sessions and predict', () => {
		expect(TESTNET_SESSIONS.accountRegistry).toBe(TESTNET_ACCOUNT.accountRegistry);
		expect(TESTNET_PREDICT.objects.accountRegistry).toBe(TESTNET_ACCOUNT.accountRegistry);
	});
});

describe('account call target vs. identity', () => {
	// Type tags and derived addresses are built from `accountPackageId`, so it must stay the
	// original id after an upgrade. Only functions newer than v1 call the latest package.
	test('Testnet keeps the original id and calls account v2 separately', () => {
		expect(TESTNET_ACCOUNT.accountPackageId).toBe(
			'0x1e57d6554b99e4ca68330322c3e5c409ba1b681642726b603bf1be92c1840ca9',
		);
		expect(TESTNET_ACCOUNT.accountPackageIdLatest).toBe(
			'0x4401eae9984271faf178b6a43c0f2f144b6274b6406aab09bf9db0b3c2b441a1',
		);
	});

	test('Mainnet keeps the original id and calls account v2 separately', () => {
		expect(MAINNET_ACCOUNT.accountPackageId).toBe(
			'0x4e1dd01465713c9d832313fed5f45c222a4d5c62a533d6da96764c8b2a245d58',
		);
		expect(MAINNET_ACCOUNT.accountPackageIdLatest).toBe(
			'0x3dbf966f4d02a3ae4b996f5d2e81603164b598f9ff5db2bd8a2bf03ffebb4316',
		);
		expect(MAINNET_SESSIONS.accountPackageIdLatest).toBe(MAINNET_ACCOUNT.accountPackageIdLatest);
		expect(MAINNET_PREDICT.packages.accountLatest).toBe(MAINNET_ACCOUNT.accountPackageIdLatest);
	});
});

describe('per-network accessors', () => {
	test('getAccountConfig returns the account slice on testnet', () => {
		expect(getAccountConfig('testnet')).toEqual({ ...TESTNET_ACCOUNT });
	});

	test('an unrecorded network throws rather than returning placeholder ids', () => {
		expect(() => getAccountConfig('devnet')).toThrow(/no account deployment recorded/);
		expect(() => getDeployment('devnet')).toThrow(/no deployment recorded for network 'devnet'/);
	});

	test('the returned config is frozen, so one caller cannot poison another', () => {
		// These are shared module singletons. Returning them unfrozen meant a caller who
		// customised a deployment in place changed what every other caller saw — including
		// across subpaths, since they read one record.
		const cfg = getAccountConfig('testnet');
		expect(Object.isFrozen(cfg)).toBe(true);
		expect(() => {
			(cfg as { accountRegistry: string }).accountRegistry = '0x' + '00'.repeat(32);
		}).toThrow(TypeError);
		expect(getAccountConfig('testnet').accountRegistry).toBe(TESTNET_ACCOUNT.accountRegistry);
	});

	test('nested records are frozen too, not just the top level', () => {
		for (const nested of [
			TESTNET_PREDICT.packages,
			TESTNET_PREDICT.objects,
			TESTNET_PREDICT.coinTypes,
			TESTNET_PREDICT.units,
			TESTNET_PREDICT.underlyings,
			...Object.values(TESTNET_PREDICT.underlyings),
		]) {
			expect(Object.isFrozen(nested)).toBe(true);
		}
	});

	test('spreading to customise still works on a frozen record', () => {
		const custom = { ...getAccountConfig('testnet'), accountRegistry: '0x' + '11'.repeat(32) };
		expect(custom.accountRegistry).toBe('0x' + '11'.repeat(32));
		expect(getAccountConfig('testnet').accountRegistry).toBe(TESTNET_ACCOUNT.accountRegistry);
	});
});

describe('the record agrees with the package root about shared objects', () => {
	// DeepBook's `Registry` is authored twice on different cadences: the root's spot/margin
	// constants track DeepBook core's own releases, while the sessions slice comes from the
	// Predict deploy manifest. They address the same object, so they must not diverge — if
	// core redeploys its registry and the Predict manifest lags, the sessions spot wrappers
	// would silently drive a stale registry. Failing here forces that to be a decision.
	test('deepbookRegistry matches the root REGISTRY_ID', () => {
		expect(TESTNET_SESSIONS.deepbookRegistry).toBe(testnetPackageIds.REGISTRY_ID);
	});
});

describe('units are reachable from every subpath, not just Predict', () => {
	test('getUnits returns the deployment-wide scale constants', () => {
		const u = getUnits('testnet');
		expect(u.quoteCoinDecimals).toBe(6);
		expect(u.fixedPointScale).toBe(1_000_000_000);
		expect(u.positionLotSize).toBe(10_000);
	});

	test('the Predict slice references the same object, so they cannot diverge', () => {
		expect(TESTNET_PREDICT.units).toBe(getUnits('testnet'));
	});

	test('an unrecorded network throws, and the message names the way out', () => {
		expect(() => getUnits('devnet')).toThrow(/no deployment recorded for network 'devnet'/);
		expect(() => getUnits('devnet')).toThrow(/your own deploy manifest/);
	});
});

describe('sessions deployment ids', () => {
	// Pinned to what is live on testnet: the `SessionsConfig` object at this id reports type
	// `<sessionsPackageIdV1>::session_config::SessionsConfig`, which is how the current sessions
	// package was told apart from the version retired by DBU-746.
	test('the sessions slice matches the deployment the SDK is pinned to', () => {
		const cfg = getSessionsConfig('testnet');
		// Sessions v10: the spot pool allowlist (v7, DBU-947), relinked to Predict v11, predict_orders v6,
		// DeepBook core v21 and deepbook_core_account v2.
		expect(cfg.sessionsPackageId).toBe(
			'0x73dabcef829b067b3095b2e91250d42948b67440dfb53eeda9e31ecb9c6a9c9c',
		);
		expect(cfg.sessionsPackageIdV1).toBe(
			'0x1908eee49d7a08d74a537d7f23766b363a145517fe0d3e0d85635d1682831ffd',
		);
		expect(cfg.sessionsConfig).toBe(
			'0xc096b97289821b27badfdf758d614bbbfa386f93d3faa409ecc1fcc6075d1186',
		);
	});

	test('it carries the account ids sessions shares, identically', () => {
		const sessions = getSessionsConfig('testnet');
		const account = getAccountConfig('testnet');
		expect(sessions.accountPackageId).toBe(account.accountPackageId);
		expect(sessions.accountRegistry).toBe(account.accountRegistry);
	});

	test('it carries the spot-only ids the Predict wrappers never take', () => {
		const cfg = getSessionsConfig('testnet');
		expect(cfg.deepbookRegistry).toMatch(ADDRESS);
		expect(cfg.deepbookCoreAccountPackageId).toMatch(ADDRESS);
	});

	test('it can address every Predict wrapper it ships', () => {
		// All four take `config: &ProtocolConfig`; without it the subpath ships builders a
		// caller cannot drive without reaching into /predict. Equality with the Predict
		// slice, not just address shape — a wrong-but-well-formed id passed the shape check
		// and the live check alike.
		expect(getSessionsConfig('testnet').protocolConfig).toBe(
			TESTNET_PREDICT.objects.protocolConfig,
		);
	});

	test('an unrecorded network throws rather than returning placeholder ids', () => {
		expect(() => getSessionsConfig('devnet')).toThrow(/no sessions deployment recorded/);
		expect(() => getSessionsConfig('devnet')).toThrow(/SessionsContract directly/);
	});

	test('the returned config is frozen, same contract as /account', () => {
		const cfg = getSessionsConfig('testnet');
		expect(Object.isFrozen(cfg)).toBe(true);
		expect(() => {
			(cfg as { sessionsConfig: string }).sessionsConfig = '0x' + '00'.repeat(32);
		}).toThrow(TypeError);
	});

	test('a SessionsContract built from it derives the same ids as an explicit config', () => {
		const cfg = getSessionsConfig('testnet');
		const fromRecord = new SessionsContract(cfg);
		const explicit = new SessionsContract({
			sessionsPackageId: cfg.sessionsPackageId,
			sessionsPackageIdV1: cfg.sessionsPackageIdV1,
			sessionsConfig: cfg.sessionsConfig,
			accountPackageId: cfg.accountPackageId,
			accountRegistry: cfg.accountRegistry,
		});
		const owner = '0x' + 'cd'.repeat(32);
		expect(fromRecord.deriveAccountId(owner)).toBe(explicit.deriveAccountId(owner));
		expect(fromRecord.deriveSessionsFieldId(owner)).toBe(explicit.deriveSessionsFieldId(owner));
	});
});

test('getSessionsConfig exposes the account call target with the original id', () => {
	const cfg = getSessionsConfig('testnet');
	expect(cfg.accountPackageIdLatest).toBe(TESTNET_ACCOUNT.accountPackageIdLatest);
	expect(cfg.accountPackageId).toBe(TESTNET_ACCOUNT.accountPackageId);
});
