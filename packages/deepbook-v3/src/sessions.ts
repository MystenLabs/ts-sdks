// Copyright (c) Mysten Labs, Inc.
// SPDX-License-Identifier: Apache-2.0
import { bcs } from '@mysten/sui/bcs';
import type { Transaction, TransactionArgument, TransactionResult } from '@mysten/sui/transactions';
import { deriveDynamicFieldID, deriveObjectID } from '@mysten/sui/utils';

import { MAINNET_SESSIONS } from './deployments/mainnet.js';
import { TESTNET_SESSIONS } from './deployments/testnet.js';
import type { NetworkArg } from './deployments/index.js';

// Provenance and scale constants, so a sessions-only consumer can answer "which deployment
// is this pinned to?" and format a custody balance without importing another subpath.
export { getDeployment, getUnits, TESTNET_DEPLOYMENT, TESTNET_UNITS } from './deployments/index.js';
export type { DeployedNetwork, NetworkArg } from './deployments/index.js';

import { AccountContract } from './account.js';
import { deriveQueueId } from './predict/queue-id.js';
import type { DeepbookSessionsConfig } from './contracts/deepbook_sessions/config-arguments.js';
import * as sessions from './contracts/deepbook_sessions/sessions.js';
import { SessionsData } from './contracts/deepbook_sessions/sessions.js';

/**
 * Deployed ids the sessions builders address.
 *
 * `accountPackageId` / `accountRegistry` are the same shared-account ids
 * {@link AccountContract} takes — sessions is an Account app, so it addresses the same
 * registry. `sessionsPackageId` and `sessionsConfig` come from the sessions deployment.
 */
export interface SessionsConfig extends DeepbookSessionsConfig {
	/** The latest `deepbook_sessions` Move-call package id. */
	sessionsPackageId: string;
	/** Original ID for v1 structs. Omit only for an unupgraded custom deployment. */
	sessionsPackageIdV1?: string;
	/** The shared `SessionsConfig` object id. */
	sessionsConfig: string;
	/**
	 * The ORIGINAL shared `account` package id. The derived account and wrapper ids and the
	 * session data key's type are built from it, so it never moves to an upgraded package.
	 */
	accountPackageId: string;
	/** The shared `AccountRegistry` object id. */
	accountRegistry: string;
	/**
	 * The latest `account` package once the network has upgraded it: the call target for any
	 * account call composed into the same PTB as these sessions calls, which link it. A PTB can't
	 * call account at an older version (`InvalidLinkage`). Absent while the network runs v1.
	 */
	accountPackageIdLatest?: string;
}

/**
 * Ids the DeepBook **spot** session wrappers need on top of {@link SessionsConfig}. The
 * Predict wrappers never take these, so they are kept off the main config rather than made
 * optional there.
 */
export interface SessionsSpotIds {
	/** DeepBook's shared `Registry` — `deepbook_registry` on the spot entrypoints. */
	deepbookRegistry: string;
	/** The `deepbook_core_account` Move package id. */
	deepbookCoreAccountPackageId: string;
}

/** Ids the Predict session wrappers need beyond {@link SessionsConfig}. */
export interface SessionsPredictIds {
	/** Every Predict wrapper takes `config: &ProtocolConfig`. */
	protocolConfig: string;
}

/**
 * @description The deployed sessions ids for `network`, so a caller does not transcribe
 * them. Generated from the deploy manifest — see `src/deployments/`. The returned object
 * also carries {@link SessionsSpotIds} for the generated spot wrappers.
 * @throws if the network has no recorded deployment, rather than returning placeholder ids.
 *
 * ```ts
 * const sessions = new SessionsContract(getSessionsConfig('testnet'));
 * ```
 */
export function getSessionsConfig(
	network: NetworkArg,
): SessionsConfig & SessionsSpotIds & SessionsPredictIds {
	// The frozen record itself, matching `/account` — returning a spread here would have
	// quietly exempted this subpath from the immutability the others guarantee.
	if (network === 'testnet') return TESTNET_SESSIONS;
	if (network === 'mainnet') return MAINNET_SESSIONS;
	throw new Error(
		`@mysten/deepbook-v3/sessions: no sessions deployment recorded for network '${network}'. ` +
			'Sessions is recorded for testnet and mainnet; for your own deployment construct a ' +
			'`SessionsConfig` ' +
			'and pass it to SessionsContract directly.',
	);
}

/** The market, queue, account and oracle objects every queued Predict session wrapper names. */
export interface SessionsQueuedOrderTarget {
	expiryMarketId: string;
	wrapperId: string;
	/**
	 * The order-flow companion's shared `OrderDesk` (`deepbook_predict_orders`). Predict's
	 * `PredictConfig.objects.orderDesk`.
	 */
	orderDesk: string;
	/**
	 * The order-flow companion's shared `QueueRegistry`, which every market's queue ID derives
	 * from. Predict's `PredictConfig.objects.queueRegistry`.
	 */
	queueRegistry: string;
	/**
	 * The market's `MarketQueue`. Defaults to the ID derived from `queueRegistry` and the market
	 * (`deriveQueueId`), which is where `queue::create_and_share` puts it.
	 */
	queueId?: string;
	/** Predict's `ProtocolConfig`. */
	protocolConfig: string;
	/** Predict's `OracleRegistry` (the propbook registry). */
	oracleRegistry: string;
	/** The market's `PythFeed`. */
	pythFeed: string;
	/** The market's `BlockScholesValueStore`. */
	blockScholesValueStore: string;
	/** The market's `BlockScholesSVIStore`. */
	blockScholesSviStore: string;
	/**
	 * Name a builder code on the order (the `enqueue_*_with_builder` wrappers, from Version 5).
	 * The session must hold an approval for this code with a max fee at or above
	 * `feePerContract` ({@link SessionsContract.approveSessionBuilder}), or the wrapper aborts
	 * `EBuilderNotApproved` / `EBuilderFeeAboveApproved`. Omitted, the order names no code.
	 */
	builder?: SessionsQueuedOrderBuilder;
}

/**
 * A builder code a queued session order names, and its fee per filled contract in FLOAT_SCALING
 * of the $1 payout (`50_000_000` = 5 cents). Predict caps the fee at its builder fee cap. `0`
 * names the code for attribution only: the fill still records `builder_code_id`.
 */
export interface SessionsQueuedOrderBuilder {
	/** The shared `BuilderCode` object ID. */
	codeId: string;
	feePerContract: number | bigint;
}

const U64_MAX = (1n << 64n) - 1n;

// The two arguments a `_with_builder` wrapper adds after the oracle objects.
function builderArguments(builder: SessionsQueuedOrderBuilder) {
	if (typeof builder.codeId !== 'string' || builder.codeId.length === 0) {
		throw new Error(`builder.codeId must be an object ID, got ${String(builder.codeId)}`);
	}
	const fee = BigInt(builder.feePerContract);
	if (fee < 0n || fee > U64_MAX) {
		throw new Error(`builder.feePerContract must be a u64, got ${fee}`);
	}
	return { code: builder.codeId, builderFeePerContract: fee };
}

// The chain refuses a zero or "unlimited" cap on every queued mint (`EMintCostCapRequired`).
function assertQueuedMaxCost(maxCost: number | bigint): void {
	const value = BigInt(maxCost);
	if (value <= 0n || value >= U64_MAX) {
		throw new Error(
			`maxCost must be above 0 and below u64::MAX on a queued mint (EMintCostCapRequired), got ${value}`,
		);
	}
}

/** The maximum session duration the contract accepts: 30 days, in milliseconds. */
export const MAX_SESSION_DURATION_MS = 30 * 24 * 60 * 60 * 1000;

/** The maximum number of distinct session addresses one Account may store. */
export const MAX_SESSIONS_PER_ACCOUNT = 20;

// `sui::dynamic_field::Field<DataKey<SessionsApp>, SessionsData>` — what a core `getObject`
// on the grant field actually returns. `DataKey` is source-empty, but Move inserts a
// hidden `dummy_field: bool` into empty structs, so the name occupies ONE zero byte
// between the id and the value. Decoding the value alone would read the field id's first
// byte as the VecMap length: garbage grants, or a silent empty list.
const SessionsDataField = bcs.struct('Field<DataKey,SessionsData>', {
	id: bcs.Address,
	name: bcs.bool(), // DataKey's hidden dummy_field
	value: SessionsData,
});

// `AccountKey(owner)` — the canonical ACCOUNT identity, a different derived object from
// the wrapper. Grant data hangs off this one.
const AccountKey = bcs.struct('AccountKey', { pos0: bcs.Address });

/** One stored session grant. */
export interface SessionGrant {
	/** The authorized ephemeral address. */
	session: string;
	/** Absolute expiry, ms since epoch. The grant is dead AT this timestamp (strict `<`). */
	expiresAtMs: bigint;
}

/**
 * SessionsContract — time-limited trading sessions over a canonical Account.
 *
 * An Account owner authorizes an ephemeral address to submit a bounded set of
 * transactions on the Account's behalf until a fixed expiry. The session key never
 * receives a reusable `Auth`: each wrapper mints app authorization internally and
 * consumes it in the same call.
 *
 * WHAT A SESSION KEY CAN DO. It cannot withdraw to an address, cannot grant or revoke
 * sessions, and cannot outlive its expiry — those all require owner auth. It CAN trade
 * the Account's full balance: the spot wrappers take a caller-chosen `Pool` and, through
 * `deepbook_core_account`, pull the account's entire Base, Quote and DEEP balance
 * (stored plus unsettled) into the embedded manager for the duration of the call, with
 * `price_limit` supplied by the caller. Nothing caps notional, restricts which pools are
 * reachable, or bounds loss to adverse pricing. Treat a session key as authority over
 * everything the Account holds, and fund an ephemeral-session Account accordingly.
 *
 * Operational precondition: an admin must have authorized `SessionsApp` on the account
 * registry. Until then — or after a `deauthorize_app` — the TRADING wrappers abort with
 * `EAppNotAuthorized`; `authorizeSession`, `revokeSession` and `sessionExpirationMs` use
 * owner auth or no auth and keep working. Note that `deauthorize_app` does not clear
 * `SessionsData`, so re-authorizing makes every still-unexpired grant live again at once
 * — it is a pause, not a kill switch. Revoking, and reading expirations, also keep
 * working if the sessions package is later version-gated.
 *
 * This class wraps the session lifecycle and the **Predict** entrypoints. The DeepBook
 * spot session wrappers are generated (see `sessionsMoveCalls`) but are not wrapped here
 * — note `placeLimitOrder` and `placeMarketOrder` put `accountRegistry` at index 2 and
 * `sessionsConfig` at 4, because `deepbookRegistry` sits between them; the other three
 * (`cancelLiveOrder`, `cancelLiveOrders`, `withdrawSettledAmounts`) take no
 * `deepbookRegistry` and so keep 1 and 3 like the Predict wrappers:
 * the surrounding spot-over-Account workflow — discovering the embedded balance manager,
 * reading resting orders and locked balances — is not modelled yet, so a wrapped builder
 * would be hard to use well. They are reachable from the generated bindings meanwhile.
 */
export class SessionsContract {
	#config: SessionsConfig;

	constructor(config: SessionsConfig) {
		this.#config = config;
	}

	// The generated thunks resolve the package address and auto-inject the shared
	// `SessionsConfig` from this object. `accountRegistry` stays an explicit argument —
	// it belongs to the account package, which is a separate codegen entry.
	get #generatedConfig() {
		return {
			sessionsPackageId: this.#config.sessionsPackageId,
			sessionsConfig: this.#config.sessionsConfig,
		};
	}

	/**
	 * @description The owner's canonical `AccountWrapper` id — derived off-chain, no read.
	 * Every builder here takes that id.
	 */
	deriveAccountWrapperId(owner: string): string {
		return new AccountContract({
			accountPackageId: this.#config.accountPackageId,
			accountRegistry: this.#config.accountRegistry,
		}).deriveAccountWrapperId(owner);
	}

	/**
	 * @description The owner's canonical ACCOUNT id — a different derived object from the
	 * wrapper. The session grants hang off this one, so this is what
	 * {@link deriveSessionsFieldId} and {@link decodeSessions} work from.
	 */
	deriveAccountId(owner: string): string {
		return deriveObjectID(
			this.#config.accountRegistry,
			`${this.#config.accountPackageId}::account_registry::AccountKey`,
			AccountKey.serialize({ pos0: owner }).toBytes(),
		);
	}

	/**
	 * @description The object id of the owner's `DataKey<SessionsApp>` dynamic field —
	 * fetch this object and pass its BCS contents to {@link decodeSessions}. There is no
	 * bulk on-chain read, so this is the route to enumerating grants.
	 */
	deriveSessionsFieldId(owner: string): string {
		// A PLAIN dynamic field, not a derived object: `account::attach` writes it with
		// `df::add` (`use fun df::add as UID.add`), whereas the account and wrapper ids are
		// claimed through `derived_object::claim`. `deriveObjectID` would wrap the tag in
		// `0x2::derived_object::DerivedObjectKey<..>` and yield an id that points at nothing.
		return deriveDynamicFieldID(
			this.deriveAccountId(owner),
			`${this.#config.accountPackageId}::account::DataKey<${this.#config.sessionsPackageIdV1 ?? this.#config.sessionsPackageId}::sessions::SessionsApp>`,
			// DataKey is source-empty; Move's hidden `dummy_field: bool` is the key's one byte.
			new Uint8Array([0]),
		);
	}

	/**
	 * @description Grant `session` authority over the Account until `now + durationMs`.
	 * Authority is derived from the transaction SENDER, so the owner must sign this.
	 * `durationMs` must be > 0 and <= {@link MAX_SESSION_DURATION_MS}; an Account holds at
	 * most {@link MAX_SESSIONS_PER_ACCOUNT} distinct addresses. Re-authorizing an address
	 * replaces its expiry in place and consumes no additional slot.
	 * @returns A function that takes a Transaction object
	 */
	authorizeSession(params: { wrapperId: string; session: string; durationMs: number | bigint }) {
		return (tx: Transaction): void => {
			tx.add(
				sessions.authorizeSession({
					config: this.#generatedConfig,
					arguments: {
						wrapper: params.wrapperId,
						session: params.session,
						durationMs: params.durationMs,
					},
				}),
			);
		};
	}

	/**
	 * @description Approve the builder code `session`'s queued orders may name, and the most
	 * they may charge per contract (`maxFeePerContract`, FLOAT_SCALING of the $1 payout; `0`
	 * allows attribution only), replacing any earlier approval. Owner-signed, and only for a
	 * session already authorized, so add it right after {@link authorizeSession} in the same
	 * transaction. Re-authorizing keeps the approval and `revokeSession` clears it. From
	 * Version 5.
	 * @returns A function that takes a Transaction object
	 */
	approveSessionBuilder(params: {
		wrapperId: string;
		session: string;
		codeId: string;
		maxFeePerContract: number | bigint;
	}) {
		return (tx: Transaction): void => {
			tx.add(
				sessions.approveSessionBuilder({
					config: this.#generatedConfig,
					arguments: {
						wrapper: params.wrapperId,
						session: params.session,
						codeId: params.codeId,
						maxFeePerContract: params.maxFeePerContract,
					},
				}),
			);
		};
	}

	/**
	 * @description Read `session`'s approved builder as `Option<SessionBuilder>` (the code ID
	 * and the max fee per contract). Compose in a dev-inspect/simulate PTB and decode the
	 * returned BCS with `sessionsMoveCalls.SessionBuilder`. A session granted before its owner
	 * approved a code returns `none`, so its orders must not name one.
	 * @returns A function that takes a Transaction object
	 */
	sessionBuilder(params: { wrapperId: string; session: string }) {
		return (tx: Transaction): TransactionResult =>
			tx.add(
				sessions.sessionBuilder({
					config: this.#generatedConfig,
					arguments: { wrapper: params.wrapperId, session: params.session },
				}),
			);
	}

	/**
	 * @description Remove `session`'s grant. Owner-signed, like `authorizeSession`.
	 * Deliberately takes no `SessionsConfig`: revocation is not version-gated, so it keeps
	 * working after the package is retired. Revoking an address that holds no grant is a
	 * silent no-op — it neither aborts nor emits, so read before and after if you need to
	 * distinguish "revoked" from "was never granted".
	 * @returns A function that takes a Transaction object
	 */
	revokeSession(params: { wrapperId: string; session: string }) {
		return (tx: Transaction): void => {
			tx.add(
				sessions.revokeSession({
					config: this.#generatedConfig,
					arguments: { wrapper: params.wrapperId, session: params.session },
				}),
			);
		};
	}

	/**
	 * @description Read one session's absolute expiry as `Option<u64>`. Compose in a
	 * dev-inspect/simulate PTB and decode the returned BCS. Not version-gated.
	 * @returns A function that takes a Transaction object
	 */
	sessionExpirationMs(params: { wrapperId: string; session: string }) {
		return (tx: Transaction): TransactionResult =>
			tx.add(
				sessions.sessionExpirationMs({
					config: this.#generatedConfig,
					arguments: { wrapper: params.wrapperId, session: params.session },
				}),
			);
	}

	// === Predict wrappers ===
	//
	// Each mirrors the Predict entrypoint of the same name, with two differences: the
	// caller supplies NO `Auth` (the wrapper mints and consumes app authorization
	// internally), and `accountRegistry` + `sessionsConfig` are threaded in. `pricer` is a
	// PTB RESULT, not an object — it comes from a preceding `expiry_market::load_live_pricer`
	// command in the same transaction. Everything else matches Predict exactly, and Predict
	// still performs all parameter validation.

	/**
	 * @description Mint a position of an exact payout quantity, as `session`. Pass
	 * `u64::MAX` for `maxCost` / `maxProbability` to leave either slippage cap
	 * effectively unbounded — the chain asserts `value <= cap`, so the max value can never
	 * trip. Both are required; there is no default.
	 * @returns A function that takes a Transaction object and returns the new order id (u256)
	 * @deprecated Retired by delayed execution (DBU-885): always aborts through Predict v4
	 * (`EDelayedExecutionRequired`). Use {@link SessionsContract.enqueueExactQuantity}.
	 */
	mintExactQuantity(params: {
		expiryMarketId: string;
		wrapperId: string;
		protocolConfig: string;
		pricer: TransactionArgument;
		lowerTick: number | bigint;
		higherTick: number | bigint;
		quantity: number | bigint;
		maxCost: number | bigint;
		maxProbability: number | bigint;
	}) {
		return (tx: Transaction): TransactionResult =>
			tx.add(
				sessions.mintExactQuantity({
					config: this.#generatedConfig,
					arguments: {
						market: params.expiryMarketId,
						accountRegistry: this.#config.accountRegistry,
						wrapper: params.wrapperId,
						config: params.protocolConfig,
						pricer: params.pricer,
						lowerTick: params.lowerTick,
						higherTick: params.higherTick,
						quantity: params.quantity,
						maxCost: params.maxCost,
						maxProbability: params.maxProbability,
					},
				}),
			);
	}

	/**
	 * @description Mint by spending up to a premium budget, flooring the quantity received.
	 * The chain requires `maxCost > 0`.
	 * @returns A function that takes a Transaction object and returns the new order id (u256)
	 * @deprecated Retired by delayed execution (DBU-885): always aborts through Predict v4.
	 * Use {@link SessionsContract.enqueueExactAmount}.
	 */
	mintExactAmount(params: {
		expiryMarketId: string;
		wrapperId: string;
		protocolConfig: string;
		pricer: TransactionArgument;
		lowerTick: number | bigint;
		higherTick: number | bigint;
		maxPremium: number | bigint;
		minQuantity: number | bigint;
		maxCost: number | bigint;
	}) {
		return (tx: Transaction): TransactionResult =>
			tx.add(
				sessions.mintExactAmount({
					config: this.#generatedConfig,
					arguments: {
						market: params.expiryMarketId,
						accountRegistry: this.#config.accountRegistry,
						wrapper: params.wrapperId,
						config: params.protocolConfig,
						pricer: params.pricer,
						lowerTick: params.lowerTick,
						higherTick: params.higherTick,
						maxPremium: params.maxPremium,
						minQuantity: params.minQuantity,
						maxCost: params.maxCost,
					},
				}),
			);
	}

	/**
	 * Mint within an all-in budget as a session. Amounts are raw Move units.
	 * Requires Sessions/Predict v2 or later.
	 * @deprecated Retired by delayed execution (DBU-885): always aborts through Predict v4.
	 * Use {@link SessionsContract.enqueueExactCost}.
	 */
	mintExactCost(params: {
		expiryMarketId: string;
		wrapperId: string;
		protocolConfig: string;
		pricer: TransactionArgument;
		lowerTick: number | bigint;
		higherTick: number | bigint;
		maxCost: number | bigint;
		minQuantity: number | bigint;
	}) {
		return (tx: Transaction): TransactionResult =>
			tx.add(
				sessions.mintExactCost({
					config: this.#generatedConfig,
					arguments: {
						market: params.expiryMarketId,
						accountRegistry: this.#config.accountRegistry,
						wrapper: params.wrapperId,
						config: params.protocolConfig,
						pricer: params.pricer,
						lowerTick: params.lowerTick,
						higherTick: params.higherTick,
						maxCost: params.maxCost,
						minQuantity: params.minQuantity,
					},
				}),
			);
	}

	/**
	 * @description Close part or all of a live position at the pricer's mark, as `session`.
	 * `minProbability` / `minProceeds` are close-side slippage floors; `0` disables either,
	 * and OMITTING them is `0` — unlike the mint caps, which are required. On a delegated
	 * key this is the direction that closes a position at any price, so pass real floors
	 * unless you mean to accept whatever the mark gives you.
	 * @returns A function that takes a Transaction object and returns `Option<u256>` — the
	 * replacement order id when a partial close leaves quantity open
	 * @deprecated Retired by delayed execution (DBU-885): always aborts through Predict v4.
	 * Account positions then have no early exit; queued fills are Open records sold with
	 * {@link SessionsContract.enqueueRedeemOpen}.
	 */
	redeemLive(params: {
		expiryMarketId: string;
		wrapperId: string;
		protocolConfig: string;
		pricer: TransactionArgument;
		orderId: bigint;
		closeQuantity: number | bigint;
		minProbability?: number | bigint;
		minProceeds?: number | bigint;
	}) {
		return (tx: Transaction): TransactionResult =>
			tx.add(
				sessions.redeemLive({
					config: this.#generatedConfig,
					arguments: {
						market: params.expiryMarketId,
						accountRegistry: this.#config.accountRegistry,
						wrapper: params.wrapperId,
						config: params.protocolConfig,
						pricer: params.pricer,
						orderId: params.orderId,
						closeQuantity: params.closeQuantity,
						minProbability: params.minProbability ?? 0,
						minProceeds: params.minProceeds ?? 0,
					},
				}),
			);
	}

	/**
	 * @description Claim a settled position in full, as `session`. Takes no pricer — the
	 * settlement price is fixed — and no quantity: a settled claim is all-or-nothing.
	 * @returns A function that takes a Transaction object
	 */
	redeemSettled(params: {
		expiryMarketId: string;
		wrapperId: string;
		protocolConfig: string;
		orderId: bigint;
	}) {
		return (tx: Transaction): void => {
			tx.add(
				sessions.redeemSettled({
					config: this.#generatedConfig,
					arguments: {
						market: params.expiryMarketId,
						accountRegistry: this.#config.accountRegistry,
						wrapper: params.wrapperId,
						config: params.protocolConfig,
						orderId: params.orderId,
					},
				}),
			);
		};
	}

	// === Queued Predict wrappers (delayed execution, DBU-885) ===
	//
	// The session form of the order-flow companion's `queue::enqueue_*`, in Sessions v3. Each
	// wrapper names the market's `MarketQueue` and the companion's `OrderDesk` next to the market.
	// Placement takes no pricer: it reads the oracle objects directly, so each wrapper takes the
	// market's three feed ids plus Predict's `OracleRegistry` (the propbook registry). Amounts are
	// raw Move units. Each returns the new queue record ID (u64). The queue and Predict perform
	// every check; the caps below are only the ones a session key should never send by accident.
	//
	// They need a config whose `sessionsPackageId` is a Sessions v3 publication, which both
	// network records are. Sessions v1 and v2 have none of them. Passing `builder` routes each to
	// its `enqueue_*_with_builder` form, from Version 5, which both network records are too.

	/**
	 * @description Queue a mint of an exact payout quantity, as `session`. `maxCost` (all-in cap)
	 * and `maxProbability` (at most 1e9) are required, and the chain refuses an "unlimited"
	 * `maxCost`.
	 * @returns A function that takes a Transaction object and returns the record id (u64)
	 */
	enqueueExactQuantity(
		params: SessionsQueuedOrderTarget & {
			lowerTick: number | bigint;
			higherTick: number | bigint;
			quantity: number | bigint;
			maxCost: number | bigint;
			maxProbability: number | bigint;
		},
	) {
		assertQueuedMaxCost(params.maxCost);
		const common = {
			...this.#queuedTarget(params),
			lowerTick: params.lowerTick,
			higherTick: params.higherTick,
			quantity: params.quantity,
			maxCost: params.maxCost,
			maxProbability: params.maxProbability,
		};
		const config = this.#generatedConfig;
		const call = params.builder
			? sessions.enqueueExactQuantityWithBuilder({
					config,
					arguments: { ...common, ...builderArguments(params.builder) },
				})
			: sessions.enqueueExactQuantity({ config, arguments: common });
		return (tx: Transaction): TransactionResult => tx.add(call);
	}

	/**
	 * @description Queue a premium-budget mint, as `session`: sized at τ under `maxPremium`, at
	 * least `minQuantity`, with the all-in debit capped by the required `maxCost`.
	 * @returns A function that takes a Transaction object and returns the record id (u64)
	 */
	enqueueExactAmount(
		params: SessionsQueuedOrderTarget & {
			lowerTick: number | bigint;
			higherTick: number | bigint;
			maxPremium: number | bigint;
			minQuantity: number | bigint;
			maxCost: number | bigint;
		},
	) {
		assertQueuedMaxCost(params.maxCost);
		const common = {
			...this.#queuedTarget(params),
			lowerTick: params.lowerTick,
			higherTick: params.higherTick,
			maxPremium: params.maxPremium,
			minQuantity: params.minQuantity,
			maxCost: params.maxCost,
		};
		const config = this.#generatedConfig;
		const call = params.builder
			? sessions.enqueueExactAmountWithBuilder({
					config,
					arguments: { ...common, ...builderArguments(params.builder) },
				})
			: sessions.enqueueExactAmount({ config, arguments: common });
		return (tx: Transaction): TransactionResult => tx.add(call);
	}

	/**
	 * @description Queue an all-in-budget mint, as `session`: sized at τ so the all-in cost fits
	 * `maxCost`, at least `minQuantity`.
	 * @returns A function that takes a Transaction object and returns the record id (u64)
	 */
	enqueueExactCost(
		params: SessionsQueuedOrderTarget & {
			lowerTick: number | bigint;
			higherTick: number | bigint;
			maxCost: number | bigint;
			minQuantity: number | bigint;
		},
	) {
		assertQueuedMaxCost(params.maxCost);
		const common = {
			...this.#queuedTarget(params),
			lowerTick: params.lowerTick,
			higherTick: params.higherTick,
			maxCost: params.maxCost,
			minQuantity: params.minQuantity,
		};
		const config = this.#generatedConfig;
		const call = params.builder
			? sessions.enqueueExactCostWithBuilder({
					config,
					arguments: { ...common, ...builderArguments(params.builder) },
				})
			: sessions.enqueueExactCost({ config, arguments: common });
		return (tx: Transaction): TransactionResult => tx.add(call);
	}

	/**
	 * @description Queue an early sell of the Open record `recordId` (its queue record ID, not
	 * the position's order ID), as `session`. `minProbability` and `minProceeds` are the close
	 * floors at τ and are required: on a delegated key, `0` closes at any price, so pass it only
	 * on purpose.
	 * @returns A function that takes a Transaction object and returns the new record id (u64)
	 */
	enqueueRedeemOpen(
		params: SessionsQueuedOrderTarget & {
			recordId: number | bigint;
			closeQuantity: number | bigint;
			minProbability: number | bigint;
			minProceeds: number | bigint;
		},
	) {
		const common = {
			...this.#queuedTarget(params),
			recordId: params.recordId,
			closeQuantity: params.closeQuantity,
			minProbability: params.minProbability,
			minProceeds: params.minProceeds,
		};
		const config = this.#generatedConfig;
		const call = params.builder
			? sessions.enqueueRedeemOpenWithBuilder({
					config,
					arguments: { ...common, ...builderArguments(params.builder) },
				})
			: sessions.enqueueRedeemOpen({ config, arguments: common });
		return (tx: Transaction): TransactionResult => tx.add(call);
	}

	// The leading arguments every queued wrapper shares, in the Move order: `(queue, market,
	// account_registry, wrapper, sessions_config, desk, config, propbook_registry, pyth, bs_values,
	// bs_svi, …)`. `sessions_config` comes from the generated config.
	#queuedTarget(params: SessionsQueuedOrderTarget) {
		return {
			queue: params.queueId ?? deriveQueueId(params.queueRegistry, params.expiryMarketId),
			market: params.expiryMarketId,
			accountRegistry: this.#config.accountRegistry,
			wrapper: params.wrapperId,
			desk: params.orderDesk,
			config: params.protocolConfig,
			propbookRegistry: params.oracleRegistry,
			pyth: params.pythFeed,
			bsValues: params.blockScholesValueStore,
			bsSvi: params.blockScholesSviStore,
		};
	}

	/**
	 * @description Decode an Account's stored grants from the raw BCS content of its
	 * `DataKey<SessionsApp>` dynamic FIELD object — the whole
	 * `Field<DataKey<SessionsApp>, SessionsData>`, as the core API returns it, not the
	 * inner `SessionsData`. Get the id from {@link deriveSessionsFieldId}.
	 *
	 * There is no bulk on-chain read — `sessionExpirationMs` answers one address at a time —
	 * so listing grants means fetching that field and decoding it here. Note the field hangs
	 * off the DERIVED ACCOUNT address, not the wrapper address; they are different objects.
	 *
	 * Expired grants are never pruned automatically and keep occupying slots, so callers
	 * managing the {@link MAX_SESSIONS_PER_ACCOUNT} cap should list, drop anything already
	 * expired, and revoke before granting again.
	 */
	static decodeSessions(contents: Uint8Array): SessionGrant[] {
		// Assert full consumption. `@mysten/bcs`'s ULEB reader indexes the underlying
		// ArrayBuffer rather than the view, so a truncated SUBARRAY — which is exactly what a
		// gRPC `content` field is — can read past its bound and decode to `[]` with no error.
		// Re-serializing and comparing lengths turns both truncation and trailing junk into a
		// throw, so "no grants" can only ever mean no grants.
		const field = SessionsDataField.parse(contents);
		const reencoded = SessionsDataField.serialize(field).toBytes();
		if (reencoded.length !== contents.length) {
			throw new Error(
				`sessions field is ${contents.length} bytes but its contents encode to ${reencoded.length}; ` +
					'the bytes are truncated or carry trailing data',
			);
		}
		return field.value.sessions.contents.map((entry) => ({
			session: entry.key,
			expiresAtMs: BigInt(entry.value),
		}));
	}

	/** Grants from {@link decodeSessions} that are still live at `nowMs`. */
	static activeSessions(grants: readonly SessionGrant[], nowMs: number | bigint): SessionGrant[] {
		const now = BigInt(nowMs);
		// The chain asserts `now < expiresAtMs`, so a grant is dead AT its expiry.
		return grants.filter((g) => now < g.expiresAtMs);
	}

	/**
	 * @description Grants that are already dead at `nowMs` — the complement of
	 * {@link activeSessions}, and the list to revoke when reclaiming slots. Use this rather
	 * than filtering by hand: `nowMs > expiresAtMs` looks equivalent but leaves the grant
	 * expiring exactly at `nowMs` occupying a slot forever.
	 */
	static expiredSessions(grants: readonly SessionGrant[], nowMs: number | bigint): SessionGrant[] {
		const now = BigInt(nowMs);
		return grants.filter((g) => now >= g.expiresAtMs);
	}
}

// === Generated bindings ===
// NOTE: this namespace carries the DeepBook spot session calls too
// (`placeLimitOrder`, `placeMarketOrder`, `cancelLiveOrder(s)`, `withdrawSettledAmounts`).
// They are generated and callable; they are simply not wrapped on `SessionsContract`.
export * as sessionsMoveCalls from './contracts/deepbook_sessions/sessions.js';
export * as sessionConfigMoveCalls from './contracts/deepbook_sessions/session_config.js';
export {
	SessionsApp,
	SessionsData,
	SessionAuthorized,
	SessionRevoked,
} from './contracts/deepbook_sessions/sessions.js';
