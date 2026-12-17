// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0
import { expect, test } from 'vitest';

import { MAINNET_CONFIG, TESTNET_CONFIG, getConfig } from '../../src/predict/config/index.js';
import { getSessionsConfig } from '../../src/sessions.js';

const ID_RE = /^0x[0-9a-f]{1,64}$/;

test('all package IDs are well-formed', () => {
	expect(TESTNET_CONFIG.packages.predict).toMatch(ID_RE);
	expect(TESTNET_CONFIG.packages.account).toMatch(ID_RE);
	expect(TESTNET_CONFIG.packages.propbook).toMatch(ID_RE);
});

test('all shared object IDs are well-formed', () => {
	for (const id of Object.values(TESTNET_CONFIG.objects)) {
		expect(id).toMatch(ID_RE);
	}
});

test('Testnet records delayed execution', () => {
	// Testnet's v5 rollout (DBU-887) introduced the delayed-execution types, and the relink to
	// Propbook v2 (DBU-1027) moved the call targets: predict_orders v2 and predict_math v2. The
	// cadence-table upgrade (DBU-1109) moved Predict to v7, the Version 5 rehearsal (DBU-1117) to
	// v8 with predict_orders v3, the P-33 SVI-decimals pass (DBU-1152) to v9 with orders v4, the fee-band pass to v10 with orders v5, and Version 6's per-underlying fee schedules (DBU-1355) to v11 with orders v6. The delayed-execution type origin stays v5, and predict_orders'
	// events stay typed by its v1 original ID.
	expect(TESTNET_CONFIG.packages.predict).toBe(
		'0xa875282fb67b3e120e664328b8eefd35c898b79a41dc0261b1fba869c1081a2e',
	);
	// v11 introduced the per-underlying fee schedule types, so it is also their origin.
	expect(TESTNET_CONFIG.packages.predictUnderlyingFees).toBe(TESTNET_CONFIG.packages.predict);
	expect(TESTNET_CONFIG.packages.predictDelayedExecution).toBe(
		'0x0654ecbed7c0f2645d9de7cb6cf08e65c2ee05cdbb39a415f17a6bd1cd92e267',
	);
	expect(TESTNET_CONFIG.packages.predictOrders).toBe(
		'0xd89945c980a32fd028f5b33d7c602aa494ddb495afe9c1c237621ab052fe813f',
	);
	expect(TESTNET_CONFIG.packages.predictOrdersV1).toBe(
		'0xd723ddef890bff70bd492cd384c913b5e7daeb6e8900cb3a5606546ac4f3907f',
	);
	expect(TESTNET_CONFIG.packages.predictMath).toBe(
		'0x2039bac8c1ec51ce3d7cb366ec36b45fdbbafe1aa2aaea0ed9bef52db40e1562',
	);
	expect(TESTNET_CONFIG.objects.orderDesk).toBe(
		'0x160fc026c4143f3dec36acfc6556379d54661d37fe28ad837b6a85e42aeddfea',
	);
	expect(TESTNET_CONFIG.objects.queueRegistry).toBe(
		'0xe9d75ed05b089d52a660a94b94963cdc89aeb7f3c75b57f76771454c81faae1f',
	);
	expect(TESTNET_CONFIG.oracle?.pythLazerState).toMatch(ID_RE);
	expect(Object.isFrozen(TESTNET_CONFIG.packages)).toBe(true);
	expect(Object.isFrozen(TESTNET_CONFIG.objects)).toBe(true);
});

test('Mainnet records delayed execution', () => {
	// Mainnet's Version 6 upgrades (DBU-1356): Predict v6 and `deepbook_predict_orders` v3 are the
	// call targets. Predict v4, which introduced delayed execution, stays the origin of its types and
	// events, and `predictV1` / `predictOrdersV1` keep the original IDs for the v1 types.
	expect(MAINNET_CONFIG.packages.predict).toBe(
		'0x28d67af320c2d0a31463518780be98e65e734e280492054286ef9075aef6aebb',
	);
	expect(MAINNET_CONFIG.packages.predictV1).toBe(
		'0x89aea622e7bb3bdd598bde87dde40ee31c9eed4971b9546e23ec83de3c48bbba',
	);
	expect(MAINNET_CONFIG.packages.predictDelayedExecution).toBe(
		'0x98235c5842831c9b5f51dc637cf34c91db2aca5510802eb6ebfec63f5b71a7bb',
	);
	expect(MAINNET_CONFIG.packages.predictOrders).toBe(
		'0x5fffcc1e52ebd237e304250783b3ce03a20ffa909002fcc147ad50ec054bcd15',
	);
	expect(MAINNET_CONFIG.packages.predictOrdersV1).toBe(
		'0x7cd41de311f8f3efb2c239b38773a4010fce3bef0120cd55f479843077c98903',
	);
	expect(MAINNET_CONFIG.packages.predictMath).toBe(
		'0x2919b07ab2b995075cf2d0f9a72aeeb2d45636d3ba2a87dda35ac6b26f124c8e',
	);
	expect(MAINNET_CONFIG.packages.accountLatest).toBe(
		'0x3dbf966f4d02a3ae4b996f5d2e81603164b598f9ff5db2bd8a2bf03ffebb4316',
	);
	// Mainnet's Predict v6 and orders v3 compile Version 6's constants, as Testnet's v11 and v6 do.
	expect(MAINNET_CONFIG.packages.predictCurrentVersion).toBe(6n);
	expect(MAINNET_CONFIG.packages.predictOrdersCurrentVersion).toBe(3n);
	// v6 introduced the per-underlying fee schedule types, so it is also their origin.
	expect(MAINNET_CONFIG.packages.predictUnderlyingFees).toBe(MAINNET_CONFIG.packages.predict);
	expect(TESTNET_CONFIG.packages.predictCurrentVersion).toBe(6n);
	expect(TESTNET_CONFIG.packages.predictOrdersCurrentVersion).toBe(3n);
	expect(MAINNET_CONFIG.objects.orderDesk).toBe(
		'0x87b0a87262aacf58eaff567eed2fb7cb0f9cbc1f5ce33ef79216cd26d13a1b5b',
	);
	expect(MAINNET_CONFIG.objects.queueRegistry).toBe(
		'0x8d4f0c671862f065ac7f2c2cb24abc47cf75ed8fc8e5e52c1d4bdfa53eee164f',
	);
	expect(MAINNET_CONFIG.oracle?.pythLazerState).toBe(
		'0xd0db9c1e9212a98120384bf78d8b8c985d87b9ee6921dffcf9d1394062911573',
	);
	expect(Object.isFrozen(MAINNET_CONFIG.packages)).toBe(true);
	expect(Object.isFrozen(MAINNET_CONFIG.objects)).toBe(true);
	// The two networks' order-flow deployments are distinct publications.
	expect(MAINNET_CONFIG.packages.predictOrders).not.toBe(TESTNET_CONFIG.packages.predictOrders);
	expect(MAINNET_CONFIG.objects.orderDesk).not.toBe(TESTNET_CONFIG.objects.orderDesk);
});

test('Mainnet sessions target v5, with the spot pool allowlist and builder approvals', () => {
	// The Mainnet Sessions v5 upgrade, relinked to Predict v6 and predict_orders v3. Sessions v4
	// brought the spot pool allowlist and builder approvals. `sessionsPackageIdV1` keeps the
	// original ID, which the `SessionsApp` dynamic-field key and the v1 session events are typed by.
	const sessions = getSessionsConfig('mainnet');
	expect(sessions.sessionsPackageId).toBe(
		'0x10730ed787e45d64328f2e6db74571315dc4dd5769347ef96965b6badebf298d',
	);
	expect(sessions.sessionsPackageIdV1).toBe(
		'0x9a068beffa019ae756f4a6d2611e9899d3c6dd888812dd9eca87535d2ac55e2a',
	);
	expect(sessions.protocolConfig).toBe(MAINNET_CONFIG.objects.protocolConfig);
});

test('quoteCoinType is the renamed USDC collateral', () => {
	// The module path is the assertion: the collateral rename means every deployment from
	// here on serves `usdc::usdc::USDC`. The package id is deliberately not pinned — that is
	// the deployment record's to own, and it moves with each republish.
	expect(TESTNET_CONFIG.quoteCoinType).toMatch(/^0x[0-9a-f]{64}::usdc::USDC$/);
});

test('BTC underlying is present and well-formed', () => {
	const btc = TESTNET_CONFIG.underlyings.BTC;
	expect(btc.symbol).toBe('BTC');
	expect(Number.isInteger(btc.propbookUnderlyingId)).toBe(true);
	expect(btc.pythFeed).toMatch(ID_RE);
	expect(btc.blockScholesValueStore).toMatch(ID_RE);
	expect(btc.blockScholesSviStore).toMatch(ID_RE);
});

test('ETH underlying is underlying 2 with its own oracle objects', () => {
	const { BTC: btc, ETH: eth } = TESTNET_CONFIG.underlyings;
	expect(eth.symbol).toBe('ETH');
	expect(eth.propbookUnderlyingId).toBe(2);
	expect(eth.pythFeed).toBe('0x0fecc87531e32a221c8c7f7876661374918de0fd0eca610f1ca996246537bca4');
	expect(eth.blockScholesValueStore).toBe(
		'0x0bdf3bde174059bbfc8c3f182d4313e801f4d4c63c0cde85aac5e00a56d6d0ba',
	);
	expect(eth.blockScholesSviStore).toBe(
		'0x4caa9167f0d4e7fe1053bfbf8aca791edea8bfabafbaaab75824054910cdb31c',
	);
	// Each underlying prices off its own feed and stores.
	expect(new Set([btc.pythFeed, eth.pythFeed]).size).toBe(2);
	expect(new Set([btc.blockScholesSviStore, eth.blockScholesSviStore]).size).toBe(2);
	expect(Object.isFrozen(TESTNET_CONFIG.underlyings)).toBe(true);
});

test('Mainnet lists BTC and ETH, each with its own oracle objects', () => {
	const { BTC: btc, ETH: eth } = MAINNET_CONFIG.underlyings;
	expect(Object.keys(MAINNET_CONFIG.underlyings)).toEqual(['BTC', 'ETH']);
	expect(eth.symbol).toBe('ETH');
	expect(eth.propbookUnderlyingId).toBe(2);
	expect(eth.pythFeed).toMatch(ID_RE);
	expect(eth.blockScholesValueStore).toMatch(ID_RE);
	expect(eth.blockScholesSviStore).toMatch(ID_RE);
	// Each underlying prices off its own feed and stores.
	expect(new Set([btc.pythFeed, eth.pythFeed]).size).toBe(2);
	expect(new Set([btc.blockScholesValueStore, eth.blockScholesValueStore]).size).toBe(2);
	expect(new Set([btc.blockScholesSviStore, eth.blockScholesSviStore]).size).toBe(2);
	expect(Object.isFrozen(MAINNET_CONFIG.underlyings)).toBe(true);
});

test('getConfig returns the testnet config', () => {
	expect(getConfig('testnet')).toBe(TESTNET_CONFIG);
});

test('getConfig throws for an unrecorded network, naming the package and the override', () => {
	expect(() => getConfig('devnet')).toThrow(/no Predict deployment recorded for network/);
	expect(() => getConfig('devnet')).toThrow(/pass `config` to PredictClient/);
});

test('getConfig returns the mainnet config', () => {
	expect(getConfig('mainnet')).toBe(MAINNET_CONFIG);
});

test('mainnet package and object IDs are well-formed', () => {
	expect(MAINNET_CONFIG.packages.predict).toMatch(ID_RE);
	expect(MAINNET_CONFIG.packages.account).toMatch(ID_RE);
	expect(MAINNET_CONFIG.packages.propbook).toMatch(ID_RE);
	for (const id of Object.values(MAINNET_CONFIG.objects)) {
		expect(id).toMatch(ID_RE);
	}
});

test('mainnet settles in Circle native USDC, not a republished copy', () => {
	// The whole point of the collateral rename: one module path resolves on both networks, and
	// on mainnet it must resolve to Circle's package rather than an in-repo coin we published.
	// This is an identity assertion on purpose — getting it wrong would settle a live market in
	// a worthless look-alike.
	expect(MAINNET_CONFIG.quoteCoinType).toBe(
		'0xdba34672e30cb065b1f93e3ab55318768fd6fef66c15942c9f7cb846e2f900e7::usdc::USDC',
	);
});

test('the two networks are distinct deployments', () => {
	expect(MAINNET_CONFIG.packages.predict).not.toBe(TESTNET_CONFIG.packages.predict);
	expect(MAINNET_CONFIG.quoteCoinType).not.toBe(TESTNET_CONFIG.quoteCoinType);
});
