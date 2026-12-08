// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { TESTNET_PREDICT } from '../../deployments/testnet.js';
import type { PredictConfig } from './types.js';

/**
 * Testnet deployment constants, read from the shared generated record in
 * `src/deployments/` rather than transcribed here. `/account` and `/sessions` read slices of
 * that same record, so a redeploy (`pnpm sync-deployment`) moves every subpath together and
 * they cannot end up addressing different deployments.
 *
 * The record is generated from the deploy tooling's `deployment.testnet.json`; see
 * `scripts/sync-deployment.ts`. `getDeployment('testnet')` names the deployment and the
 * deepbookv3 commit these ids came from.
 */
export const TESTNET_CONFIG: PredictConfig = Object.freeze({
	// The record widens `network` to `string` so the published types don't pin a literal;
	// this file is the testnet config by construction.
	network: 'testnet',
	// Delayed execution (DBU-885) is recorded on Testnet. The generated record carries the package
	// IDs that move with upgrades (Predict, `deepbook_predict_orders`, `deepbook_predict_math`) and
	// the Lazer `State`. The three IDs pinned below are in no publication record and never move:
	// the Predict version that introduced delayed execution (Testnet v5), which defines its new
	// types and events, and the `OrderDesk` and `QueueRegistry` that `deepbook_predict_orders`'s
	// `init` shared at publish.
	packages: Object.freeze({
		...TESTNET_PREDICT.packages,
		predictDelayedExecution: '0x0654ecbed7c0f2645d9de7cb6cf08e65c2ee05cdbb39a415f17a6bd1cd92e267',
		// The Predict version that introduced per-underlying fee schedules (Testnet v11), which
		// defines `UnderlyingFeesUpdated`.
		predictUnderlyingFees: '0xa875282fb67b3e120e664328b8eefd35c898b79a41dc0261b1fba869c1081a2e',
		// The version constants the call targets compile (Version 6: Predict 6, orders 3, as Mainnet
		// will ship them), not their Testnet package numbers (v11, v6). Move them with the call
		// targets.
		predictCurrentVersion: 6n,
		predictOrdersCurrentVersion: 3n,
	}),
	objects: Object.freeze({
		...TESTNET_PREDICT.objects,
		orderDesk: '0x160fc026c4143f3dec36acfc6556379d54661d37fe28ad837b6a85e42aeddfea',
		queueRegistry: '0xe9d75ed05b089d52a660a94b94963cdc89aeb7f3c75b57f76771454c81faae1f',
	}),
	quoteCoinType: TESTNET_PREDICT.quoteCoinType,
	coinTypes: TESTNET_PREDICT.coinTypes,
	units: TESTNET_PREDICT.units,
	underlyings: Object.freeze({
		...TESTNET_PREDICT.underlyings,
		// ETH was registered after the initial deployment, so it is in no deployment record.
		// Propbook underlying 2 reads Pyth Lazer feed 2 and Block Scholes base asset ETH. Its feed
		// and stores were created in tx CBy1BFtgZntcroXAfgKb7QdxDcZ1bju4ouutQgc8VBDC and
		// registered with Predict in tx L3YmC9iViAqBa77Py9pnF2oTZqCvuw5dXfbyWA7SJKi.
		ETH: Object.freeze({
			symbol: 'ETH',
			propbookUnderlyingId: 2,
			pythFeed: '0x0fecc87531e32a221c8c7f7876661374918de0fd0eca610f1ca996246537bca4',
			blockScholesValueStore: '0x0bdf3bde174059bbfc8c3f182d4313e801f4d4c63c0cde85aac5e00a56d6d0ba',
			blockScholesSviStore: '0x4caa9167f0d4e7fe1053bfbf8aca791edea8bfabafbaaab75824054910cdb31c',
		}),
	}),
	oracle: TESTNET_PREDICT.oracle,
});
