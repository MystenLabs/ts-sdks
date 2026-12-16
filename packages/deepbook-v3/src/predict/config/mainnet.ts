// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0

import { MAINNET_PREDICT } from '../../deployments/mainnet.js';
import type { PredictConfig } from './types.js';

/**
 * Mainnet deployment constants, read from the shared generated record in
 * `src/deployments/` rather than transcribed here. `/account` and `/sessions` read slices of
 * that same record, so a redeploy (`pnpm sync-deployment`) moves every subpath together and
 * they cannot end up addressing different deployments.
 *
 * The record is generated from the deploy tooling's `deployment.mainnet.json`; see
 * `scripts/sync-deployment.ts`. `getDeployment('mainnet')` names the deployment and the
 * deepbookv3 commit these ids came from.
 */
export const MAINNET_CONFIG: PredictConfig = Object.freeze({
	// The record widens `network` to `string` so the published types don't pin a literal;
	// this file is the mainnet config by construction.
	network: 'mainnet',
	// Delayed execution (DBU-885) is recorded on Mainnet. The generated record carries the package
	// IDs that move with upgrades (Predict, `deepbook_predict_orders`, `deepbook_predict_math`) and
	// the Lazer `State`. The three IDs pinned below are in no publication record and never move:
	// the Predict version that introduced delayed execution (Mainnet v4), which defines its new
	// types and events, and the `OrderDesk` and `QueueRegistry` that `deepbook_predict_orders`'s
	// `init` shared at publish.
	packages: Object.freeze({
		...MAINNET_PREDICT.packages,
		predictDelayedExecution: '0x98235c5842831c9b5f51dc637cf34c91db2aca5510802eb6ebfec63f5b71a7bb',
		// The Predict version that introduced per-underlying fee schedules (Mainnet v6), which
		// defines `UnderlyingFeesUpdated`.
		predictUnderlyingFees: '0x28d67af320c2d0a31463518780be98e65e734e280492054286ef9075aef6aebb',
		// The version constants the call targets compile: Predict v6 compiles 6 and orders v3 compiles
		// 3. Move them with the call targets.
		predictCurrentVersion: 6n,
		predictOrdersCurrentVersion: 3n,
	}),
	objects: Object.freeze({
		...MAINNET_PREDICT.objects,
		orderDesk: '0x87b0a87262aacf58eaff567eed2fb7cb0f9cbc1f5ce33ef79216cd26d13a1b5b',
		queueRegistry: '0x8d4f0c671862f065ac7f2c2cb24abc47cf75ed8fc8e5e52c1d4bdfa53eee164f',
	}),
	quoteCoinType: MAINNET_PREDICT.quoteCoinType,
	coinTypes: MAINNET_PREDICT.coinTypes,
	units: MAINNET_PREDICT.units,
	underlyings: Object.freeze({
		...MAINNET_PREDICT.underlyings,
		// ETH was registered after the initial deployment, so it is in no deployment record, as on
		// Testnet. Propbook underlying 2 reads Pyth Lazer feed 2 and Block Scholes base asset ETH.
		// The Pyth feed was created on 2026-12-16 (tx HGVYxUmuRxj7KtiDFyCs1WGx43XAGErdMCX1oHiaMxw5).
		// The V6 cutover multisig (tx 3KubE1adTMENb6wfxYoFzhkDYMhuZdmWCAfRH25ybiEo, executed
		// 2026-12-17) created both Block Scholes stores and registered them for underlying 2.
		ETH: Object.freeze({
			symbol: 'ETH',
			propbookUnderlyingId: 2,
			pythFeed: '0xc7a81b672cba9df709fbe57f12215f7c93f5eb64acca69e6110f6073322494f4',
			blockScholesValueStore: '0x31ddc99c33db26548c6b22ef89986999e8b91fcfcebfc80d76332c58e6e03772',
			blockScholesSviStore: '0x99aebe601d4e2806567d5e938916e328689751a118a6a50590f0f7a2bc14648a',
		}),
	}),
	oracle: MAINNET_PREDICT.oracle,
});
