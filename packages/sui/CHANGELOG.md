# @mysten/sui.js

## 3.2.1

### Patch Changes

- 060f2ad: `isValidSignature`, `isValidPersonalMessageSignature` and `isValidTransactionSignature`
  now return `false` for a signature that parses and makes offline verification throw, such as an
  Ed25519 signature that is one byte short or a multisig whose bitmap selects a member that does not
  exist. `verifySignature`, `verifyPersonalMessageSignature` and `verifyTransactionSignature` report
  the same signatures as invalid. A zkLogin signature verified offline still throws, and so does an
  argument of the wrong type, such as a base64 string passed as the transaction bytes.
- 060f2ad: `Ed25519Keypair`, `Secp256k1Keypair`, `Secp256r1Keypair`, `Secp384r1Keypair` and
  `MLDSA65Keypair` now hold their key in a `#private` field, so `JSON.stringify`, `structuredClone`
  and `util.inspect` no longer include the secret key. A method called on a keypair through a
  `Proxy`, such as a Vue `reactive` object, now throws: keep the keypair outside the proxy, for
  example with Vue's `markRaw` or `shallowRef`.

## 3.2.0

### Minor Changes

- 8d888b1: Decode the coin regulation variants that Sui protocol v146 puts on chain:
  `EndOfEpochTransactionKind::FreezeListCreate` and the `FrozenAddress { seizedFrom, seizeAuth }`
  funds withdrawal source. BCS, the transaction input schema, and the gRPC and GraphQL clients read
  and write both, and the gRPC types and GraphQL schema are regenerated to include them. Coin and
  gas selection count a `FrozenAddress` withdrawal against the seized address.

  The deprecated JSON-RPC wallet-standard types and the wallet-sdk JSON-RPC mappers represent the
  new withdrawal source as `{ frozenAddress: { seizedFrom, seizeAuth } }`.

- cb88e7e: Add `SECP384R1` to the gRPC `SignatureScheme` enum (`GrpcTypes.SignatureScheme`).
- 1e1cb5a: Add Secp384r1 (NIST P-384 ECDSA) keypairs and public keys at
  `@mysten/sui/keypairs/secp384r1`, with signature scheme flag `0x09`, 48-byte `suiprivkey` secret
  keys, and Secp384r1 members in multisig. `decodeSuiPrivateKey` now rejects a secret key whose
  length does not match its scheme.

## 3.1.2

### Patch Changes

- dba8b65: `MultiSigSigner` matches member signers by their public key instead of their address. A
  signer whose `toSuiAddress()` is an account it signs for as an alias, or a legacy-address zkLogin
  signer, can now be a member.

## 3.1.1

### Patch Changes

- d8e296c: Treat `ValidDuring` and `Validity` `minTimestamp` and `maxTimestamp` as Unix seconds when
  converting to and from gRPC. They were treated as milliseconds.

## 3.1.0

### Minor Changes

- 6522e9c: Export `coreClientResolveTransactionPlugin` from `@mysten/sui/transactions`, a build
  plugin that resolves a transaction from plain Core API reads instead of simulating it.

## 3.0.2

### Patch Changes

- 801bb74: Document that an ML-DSA-65 key used for Sui must not sign for other protocols.
- 64aab47: Pin `@noble/post-quantum` to exactly 0.7.1, so ML-DSA-65 signing only changes with an SDK
  release.

## 3.0.1

### Patch Changes

- ada26cb: `parseTransactionBcs` returns `SuiClientTypes.TransactionData` and decodes every
  transaction kind. `parseTransactionDataBcs` is a deprecated alias of it, and
  `parseTransactionBcs(bytes, true)` is deprecated in favor of
  `Transaction.fromKind(bytes).getData()`.

## 3.0.0

### Major Changes

- 233b207: Expand the Core API queries:

  - `listTransactions` filters accept `affectedAddress` and `affectedObject`. Filter predicates are
    ANDed: `sender` combines with one of `affectedAddress`, `affectedObject` or `function` on
    transactions, and with `emitModule` or `eventType` on events.
  - Package- and module-level `function` filters can be paginated. `emitModule` and `eventType`
    accept a package-only prefix, and a generic `eventType` without type arguments matches every
    instantiation.
  - `listTransactions` and `listEvents` accept `startCheckpoint` (inclusive) and `endCheckpoint`
    (exclusive), and `after` and `before` can be combined to read a window in either `order`.
  - `SuiGraphQLClient` returns the same page cursors as `SuiGrpcClient`: an empty page has `null`
    cursors, and a final page ends at its last item.
  - `doGasSelection` is an option of `simulateTransaction` on every client.
  - `EventEntry.checkpoint` is always set, and `listEvents` throws when the server omits a required
    event field such as the checkpoint, package, module, sender, type, transaction digest or index.
  - Add `listCheckpoints` to the Core API and as a top-level method on `SuiGrpcClient` and
    `SuiGraphQLClient`. It pages through checkpoint summaries with the same `limit`, `order`, cursor
    and checkpoint range options as `listTransactions`. Custom `CoreClient` subclasses must
    implement it.

- 98cb619: `client.core.listDynamicFields` accepts `include: { value: true }`. For a dynamic object
  field, `value` is the child object's type and BCS content on `SuiGrpcClient` too, matching
  `SuiGraphQLClient` and `valueType` (it was the child's ID). `getDynamicField` always sets
  `valueType`.
- 693482d: Add `SuiGraphQLClient.subscribe` for typed GraphQL subscriptions over server-sent events,
  and the `subscriptionUrl` client option. `SuiGraphQLRequestError` now extends `SuiClientError` and
  is also thrown for network failures and unreadable or malformed response bodies, with the original
  error as `cause` and a `reason` (a new `SuiClientTypes.RetryReason`) when retrying may help. The
  client's `url` must be an absolute http(s) URL or a path starting with `/`. GraphQL response
  errors include `extensions`.
- 1bf4878: Update the generated gRPC types to the latest `sui-apis`. `GetPackageRequest` has a
  `selector` oneof, which its type marks as required. Requests with unset oneof fields no longer
  throw.
- 19d3a1c: The gRPC-web transport, whether built by `SuiGrpcClient` or constructed as
  `GrpcWebFetchTransport` from `@mysten/sui/grpc`:

  - uses the smaller binary wire format by default instead of base64 text. Pass `format: 'text'` for
    proxies that only support the text format.
  - reports network failures (fetch `TypeError`s, from a failed request or a failed response body
    read) as `UNAVAILABLE` instead of `INTERNAL`.
  - rejects a `baseUrl` that is neither an absolute http(s) URL nor a path starting with `/` when it
    is constructed.

- f43f64d: Remove the deprecated JSON-RPC transport. Use `SuiGrpcClient` from `@mysten/sui/grpc`
  (recommended) or `SuiGraphQLClient` from `@mysten/sui/graphql`; both implement the same core API
  and top-level methods. See
  [Migrating from JSON-RPC](https://sdk.mystenlabs.com/sui/migrations/sui-2.0/json-rpc-migration)
  for method-by-method replacements, and
  [Migrate to 3.0](https://sdk.mystenlabs.com/sui/migrations/sui-3.0) for the other breaking changes
  in this release.

  Removed:

  - The JSON-RPC client and everything `@mysten/sui/jsonRpc` exported, including `SuiJsonRpcClient`,
    `isSuiJsonRpcClient`, `JsonRpcHTTPTransport`, `JsonRpcError`, `SuiHTTPStatusError`,
    `getJsonRpcFullnodeUrl`, and all JSON-RPC request/response types (`SuiTransactionBlockResponse`,
    `SuiObjectResponse`, `SuiMoveNormalizedType`, `ObjectOwner`, `DevInspectResults`, ...). Pass a
    full node URL such as `https://fullnode.mainnet.sui.io:443` directly to `SuiGrpcClient`'s
    `baseUrl`. The `@mysten/sui/jsonRpc` entry point still exists so packages that import it keep
    loading, but its classes and functions throw, `isSuiJsonRpcClient` returns `false`, and its
    types are `any`.
  - `normalizedTypeToMoveTypeSignature` from `@mysten/sui/transactions`, which converted JSON-RPC
    normalized Move types to `SuiClientTypes.OpenSignature`. The core API's `getMoveFunction`
    already returns `OpenSignature`s.
  - Support for untyped pure values (`UnresolvedPure` inputs, such as raw Move call arguments in v1
    transaction JSON restored with `Transaction.from`). `SuiJsonRpcClient` serialized them from the
    Move function signature; `SuiGrpcClient` and `SuiGraphQLClient` reject them. Pass typed values
    such as `tx.pure.u64(...)` instead.

- 659c915: Building or serializing a transaction that calls `0x2::address_alias` now throws.
  Configure the restricted list with the new `restrictedMoveCalls` option on `SuiGrpcClient` and
  `SuiGraphQLClient` (`package`, `package::module` or `package::module::function` entries; default
  `DEFAULT_RESTRICTED_MOVE_CALLS`), which applies wherever a transaction is built with that client,
  including `signAndExecuteTransaction`, `simulateTransaction`, the executors and dapp-kit. `build`,
  `toJSON`, `sign` and `getDigest` also take `restrictedMoveCalls`, which takes precedence; pass
  `[]` to allow all calls. `findRestrictedMoveCalls` runs the same check on a transaction's data
  without throwing, and `validateRestrictedMoveCalls` checks a list's entries.
- 2cb1611: Transaction results changed shape and match across transports:

  - Transaction data (`include: { transaction: true }`) has a `kind` discriminated union:
    `kind.ProgrammableTransaction`, a variant for each system transaction, and
    `{ $kind: 'Unknown', Unknown: true }` for kinds the SDK does not recognize. The top-level
    `inputs` and `commands` remain for programmable and programmable system transactions.
  - `SuiClientTypes.TransactionData` is a read type: `sender` and every `gasData` field are always
    set, inputs, commands and expirations carry `$kind`, shared object inputs can have
    `mutability: 'NonExclusiveWrite'`, and builder-only unresolved inputs and intents are gone.
    Decode transaction bytes into it with the new `parseTransactionDataBcs` from
    `@mysten/sui/client`; `parseTransactionBcs` returns the builder's snapshot type.
  - `SuiClientTypes.Transaction` has a `sender` on every client, without `include.transaction`.
    System transactions report `0x0`. `parseGrpcTransactionResponse` needs `transaction.sender` in
    the read mask.
  - BCS schemas decode every current system transaction: `bcs.SharedObjectRef` encodes
    `bcs.SharedObjectMutability`, `bcs.Owner` adds `Party`, and `bcs.MoveObjectType` renames
    `AccumulatorBalanceWrapper` to `SuiBalanceAccumulatorField` and adds `BalanceAccumulatorField`.
  - `bcs.TransactionKind` system variants decode to named structs instead of tuples
    (`ChangeEpoch.systemPackages`, cancelled transaction version assignments, stored execution time
    observations), and `*ObjInitialSharedVersion` fields are renamed to
    `*ObjectInitialSharedVersion`. The encoded bytes are unchanged.
  - GraphQL reads an event's `packageId` and `module` from the transaction's top-level command,
    reports `0x0` as the sender of system transaction events, and reports the failing `command` for
    every execution error. Unchanged consensus objects without a version report `version: null`.
  - `SuiGraphQLClient` `getTransaction` and `listTransactions` return every event and object type of
    a transaction, not just the first 50.
  - Execution errors in `effects.status` match across transports. GraphQL's top-level `status` error
    distinguishes only `MoveAbort`; other errors are `Unknown`.
  - `MoveLocation.function` is removed; use `functionName`.
  - `bcs.TransactionEffects` decodes to named structs instead of tuples: V2 `changedObjects` entries
    are `{ objectId, inputState, outputState, idOperation }`, `unchangedConsensusObjects` entries
    are `{ objectId, kind }`, version/digest pairs are `{ version, digest }`, `ObjectIn.Exist` is
    `{ version, digest, owner }`, `ObjectOut.ObjectWrite` is `{ digest, owner }`, `MoveAbort` is
    `{ location, abortCode }`, accumulator `IntegerTuple` values are `{ first, second }` and
    `EventDigest` entries are `{ eventIndex, digest }`, V1 `modifiedAtVersions` entries are
    `{ objectId, version }`, and V1 object references with owners are `{ reference, owner }`. The
    `InsufficientBalanceForWithdraw` error variant is renamed to `InsufficientFundsForWithdraw` and
    `congested_objects` to `congestedObjects`. The encoded bytes are unchanged.
  - `bcs.MultiSig` and `bcs.MultiSigPublicKey` fields are camelCase: `multisig_pk` is `multisigPk`
    and `pk_map` is `pkMap`, including in `MultiSigStruct` and the `multisig` returned by
    `parseSerializedSignature`, which keeps the old names as deprecated aliases.

- faf8d74: Add `client.verifySignature`, which verifies a `personalMessage` or `transaction`
  signature for an `address` on the node, accepting signatures from the address's current address
  aliases (`checkAddressAliases: false` for a strict check), and `client.getAddressAliases`. Both
  are on `SuiGrpcClient`, `SuiGraphQLClient` and `client.core`, and `CoreClient` has a new abstract
  `verifySignature` method. `verifySignature` requires `address` and throws when the node can't
  check address aliases. `verifyZkLoginSignature` is deprecated in favor of `verifySignature` and
  now checks address aliases too.

  The personal message and transaction helpers in `@mysten/sui/verify` take a `client` or
  `offline: true`; without either they verify offline and log a warning. With a client, the node
  verifies signatures and checks address aliases when an `address` is given; `offline: true`
  verifies locally and throws for zkLogin signatures. `verifyPersonalMessageSignature` and
  `isValidPersonalMessageSignature` accept a string message, and `PublicKey.verifyAddress`
  normalizes the address it is given.

### Minor Changes

- d4e4406: Refresh the `@mysten/sui/graphql/schema` typings from the current GraphQL schema,
  including its subscription types.
- 52660ab: Add resumable ledger streams: `streamCheckpoints`, `streamTransactions` and
  `streamEvents` on `SuiGrpcClient`, `SuiGraphQLClient` and `client.core`. Streams read history in
  either order, follow new checkpoints live, reconnect automatically, and give every item a
  `resumeToken` to resume from. Stream errors are `SuiStreamError`s, and failed MVR requests throw
  `MvrRequestError`.

### Patch Changes

- e39d2a9: `SuiGraphQLClient` fills `cleverError.errorCode` on Move aborts, and reports a
  `cleverError` for clever aborts that have only a line number, matching `SuiGrpcClient`.
  `SuiGrpcClient` Move abort messages now include the base64 value of a clever error constant that
  can't be rendered, as `SuiGraphQLClient` messages do.
- 233b207: `SuiGraphQLClient` ignores fields it does not know in transaction, effects and
  balance-change JSON, and enum values it does not know in effects and balance changes, so responses
  from a newer server still parse. In transaction data, an enum value it does not know is mapped as
  on `SuiGrpcClient`: a newer transaction kind or input reads as `Unknown`.
- 1871849: gRPC returns the transaction `epoch` when `effects` are not included.

## 2.39.1

## 2.39.0

### Minor Changes

- 401d6d1: Add the `TransactionExpired` execution error, which Sui returns when a transaction's
  consensus commit timestamp is outside its `ValidDuring` or `Validity` timestamp window. Raise
  `MAX_PROTOCOL_VERSION` to 141.

## 2.38.0

### Minor Changes

- 7b88b72: Add mnemonic derivation for ML-DSA-65: `MLDSA65Keypair.deriveKeypair` and
  `deriveKeypairFromSeed` derive keys at `m/94'/784'/0'/0'/0'` with SLIP-0010 (hardened only,
  `ML-DSA-65 seed` master key), matching `sui keytool`.

  Ed25519 and ML-DSA-65 share one SLIP-0010 implementation. Derivation paths for both now reject
  indices of 2^31 and above and non-canonical index spellings, which would otherwise wrap onto
  another account, and seeds outside the SLIP-0010 range of 16 to 64 bytes.

## 2.37.0

### Minor Changes

- 785655d: Fix verifying multisig signatures with zkLogin members: the client passed to
  `verifyTransactionSignature`, `verifyPersonalMessageSignature`, `publicKeyFromSuiBytes`, or
  `MultiSigPublicKey.fromPublicKeys` (new optional `client` option) is now used to verify each
  zkLogin member. zkLogin signatures are now verified against the identifier's own address rather
  than one derived from the signature, so a member's signature must come from that member's zkLogin
  identity.

### Patch Changes

- 3aa65e2: Speed up BCS parsing and serialization: faster ULEB, integer and byte reads and writes,
  enum and option encoding, string decoding, and a single input conversion per write for transformed
  types. Base58, base64 and hex helpers in `@mysten/utils` are faster and no longer depend on
  `@scure/base`. Sui address and object digest encoding is faster.

  Behaviour changes:

  - `BcsReader.readBytes` and `readULEB` throw instead of reading past the end of a view into the
    rest of its buffer.
  - `bcs.option(T)` returns `null`/`undefined` when `T` reads as `null`/`undefined` (for example a
    nested option's inner `None`), instead of `true`.
  - `bcs.Address.serializedSize` and `bcs.ObjectDigest.serializedSize` throw on invalid input
    instead of returning a size.

## 2.36.0

### Minor Changes

- ad42dd8: Add ML-DSA-65 (FIPS 204) support: `MLDSA65Keypair` and `MLDSA65PublicKey` under
  `@mysten/sui/keypairs/mldsa65`, signature scheme flag `0x07`, and ML-DSA-65 members in multisig
  and the verify helpers.

### Patch Changes

- 7a9b3e5: Avoid initializing Poseidon when importing keypairs or parsing signatures by separating
  zkLogin public-key encoding helpers from address-seed hashing.

## 2.35.0

### Minor Changes

- 55b1d3f: Add `gasPaymentMocked` to `simulateTransaction` results, which is `true` when the node
  simulated with a mocked gas coin because the transaction had no gas payment, and export
  `MOCKED_GAS_OBJECT_ID` from `@mysten/sui/utils`

## 2.34.0

### Minor Changes

- 953e584: Add `requestSuiFromFaucetV3` for proof-of-work faucets on devnet, testnet, and localnet.
  The helper fetches and validates a challenge, computes Argon2d proof-of-work, and submits it to
  `/v3/gas`, with cancellation and a configurable timeout. Export `FaucetResponseV3` and
  `FaucetError`, including server error codes and transaction digests.

  Use Node's asynchronous native Argon2d when available, with Noble as the fallback for Node 22 and
  browsers.

  Use V3 for devnet/testnet and local PoW faucets. Keep using `requestSuiFromFaucetV2` for local
  no-PoW faucets. V3 pays into address balances and returns `digest` and `amountMist` instead of
  `coins_sent`. Payout submissions are not automatically retried.

## 2.33.2

### Patch Changes

- d6ba632: `client.core.defaultNameServiceName` now returns `{ data: { name: null } }` for an
  address without a default SuiNS name on the gRPC and GraphQL clients, matching JSON-RPC.
  Previously gRPC threw a `NOT_FOUND` `RpcError` and GraphQL threw `Missing response data`.

## 2.33.1

## 2.33.0

### Minor Changes

- 2e9856f: Add `getData()` to `TransactionDataBuilder` so `Transaction.from` can create a
  `Transaction` from a `TransactionDataBuilder` instance

## 2.32.0

### Minor Changes

- 4394023: `SuiGrpcClient`, `GrpcWebFetchTransport`, and `SuiGraphQLClient` now send an
  `x-sui-client-protocol-version` header with the highest protocol version whose types the SDK can
  decode. `SuiGrpcClient` adds the header for custom transports too, including native gRPC, while
  preserving explicit transport and per-call metadata overrides.

## 2.31.3

### Patch Changes

- 59dedfe: Report unsupported enum variants and their expected values when parsing transaction data.

## 2.31.2

### Patch Changes

- 8508156: Break the circular dependency between struct-tag and named-package utilities to prevent
  initialization errors in Next.js Turbopack production builds.

## 2.31.1

### Patch Changes

- c3966e2: Limit automatic gas selection in the JSON-RPC transaction resolver to 256 payment
  entries, including any address-balance reservation. Preserve the existing single-page coin fetch
  and its default limit, then truncate the filtered coins without enforcing a combined transaction
  input limit.

## 2.31.0

### Minor Changes

- 15eb25e: Add wire-level support for `SenderAllowance` funds withdrawals (`sui::allowance`,
  protocol v137). `bcs.WithdrawFrom`, the transaction input schema, and `Inputs.FundsWithdrawal`
  accept `{ $kind: 'SenderAllowance', SenderAllowance: { funder, allowance } }`, and the gRPC,
  GraphQL, and JSON-RPC clients decode and encode the new source when reading, simulating, and
  resolving transactions.

  Add `tx.balance({ allowance, balance, type })` and `tx.coin({ allowance, balance, type })` to
  resolve allowance IDs and redeem their withdrawals automatically. A known `{ objectId, funder }`
  reference skips metadata lookup. Allowance spends never fall back to the sender's funds. A shared
  resolver handles the separate allowance and coin intents, reserving allowance withdrawals before
  ordinary coin selection. Both helpers accept decimal strings for `balance`. App-bound allowances
  accept `{ objectId, app: { type, permit }, funder? }` with a `SpendPermit<A>` from an app
  authorization call.

  Account for allowance reservations when selecting ordinary coins and gas, including transactions
  where the sender or gas sponsor is also the allowance's funder.

  Resolve MVR coin and app types before allowance metadata checks. Require decimal digits in string
  amounts, rejecting empty or whitespace-only values. Upgrade read-only allowance inputs to mutable
  when spending, including with a known funder.

  Add `tx.withdrawal({ amount, type, from: 'allowance', allowance, funder })` and `from: 'sponsor'`.
  Omitting `from` defaults to the sender. Export `WithdrawalOptions` with required allowance and
  funder fields only for allowance withdrawals.

### Patch Changes

- 15eb25e: `SuiJsonRpcClient` core transaction reads now report the genesis transaction's
  placeholder signature, matching gRPC and GraphQL, instead of an empty signature list.

## 2.30.0

### Minor Changes

- cc2aec1: Add `assumeSufficientAddressBalances` build option to resolve `tx.coin()` and
  `tx.balance()` from address balance without a client. On a full build that needs no other
  resolution, doesn't use `tx.gas`, and already has a `ValidDuring` or `Validity` expiration, it
  also sets an unset gas payment to `[]`

## 2.29.0

### Minor Changes

- ee96ca4: `GrpcWebFetchTransport` exported from `@mysten/sui/grpc` is now a subclass of the
  transport of the same name from `@protobuf-ts/grpcweb-transport`, fixing two defects in it. Status
  messages are decoded instead of arriving percent-encoded as `Object%20not%20found:%200x1`. A call
  ended by an abort takes its status from the reason: `DEADLINE_EXCEEDED` for an
  `AbortSignal.timeout`, the status a reason carrying one gives, and `CANCELLED` for anything else,
  where upstream reports all but a standard `AbortError` as `INTERNAL`.

  `@mysten/sui/grpc` also exports the `RpcError` class and the `GrpcStatusCode` enum, so the errors
  gRPC calls produce can be narrowed and coded without a direct `@protobuf-ts/*` dependency.

  `SuiGrpcClient` builds one of these by default and now forwards the rest of `GrpcWebOptions`
  (`fetch`, `format`, `meta`, `timeout`, `interceptors`, `jsonOptions`, `binaryOptions`) to it,
  which were previously accepted and ignored. A transport passed in by the caller is used as given.

## 2.28.0

### Minor Changes

- 5c16cf4: Add BCS, transaction schema, and gRPC support for `Validity` transaction expirations and
  allowed proposers. Also synchronize recently added transaction and execution error variants.

  The deprecated v1 JSON transaction format now represents `ValidDuring` and `Validity` expirations
  instead of collapsing them to `{ None: true }`. Previously a `Transaction.serialize()` ->
  `Transaction.from()` round trip silently discarded the expiration — and, for `Validity`, the set
  of validators allowed to propose the transaction — so the rebuilt transaction signed materially
  broader bytes. An expiration the v1 reader does not recognize is now an error rather than a silent
  downgrade.

## 2.27.1

### Patch Changes

- 52d0c93: Reduce GraphQL object batch sizes to stay below the service request payload limit.

## 2.27.0

### Minor Changes

- 7c696dc: Add transaction checkpoint and timestamp metadata to the Core API, and support parsing V1
  transaction effects.

## 2.26.2

### Patch Changes

- f2f7048: Upgrade workspace dependencies, remove the legacy dapp-kit package, and migrate the
  remaining consumers to the current gRPC-based dapp-kit. Remove the legacy API reference while
  retaining the migration guide and deprecation notice.

## 2.26.1

### Patch Changes

- c8d3046: Restore backwards-compatible `ObjectError.code` values for gRPC object lookups. Missing
  objects now report the long-standing `notExists` code (instead of the raw gRPC status number `'5'`
  introduced in 2.26.0), so handlers written against earlier releases keep working on every
  transport. Other gRPC statuses use the status name (for example `'INTERNAL'`) as the code, and
  unrecognized statuses map to `'unknown'`. The transport-neutral `reason` field is unchanged and
  remains the preferred way to detect missing objects.

## 2.26.0

### Minor Changes

- 87989d5: Add transport-neutral `ObjectError` and `TransactionError` lookup details across the Core
  API clients. The existing transport-specific `ObjectError.code` field and `(code, message)`
  constructor remain supported; the transport-neutral `reason`, resource identity, and `cause`
  fields are additive.

## 2.25.0

### Minor Changes

- f76883d: Forward the last four Core API methods to the top-level clients. `getCurrentSystemState`,
  `getProtocolConfig`, `getChainIdentifier`, and `getDynamicObjectField` were reachable only through
  `client.core`, so `SuiGrpcClient` and `SuiGraphQLClient` now expose the complete Core API surface
  as top-level methods.

  Also fixes `GraphQLCoreClient.getCurrentSystemState` and `getProtocolConfig`, which declared no
  parameters and so silently dropped the `signal` option the contract and the gRPC implementation
  both accept. Both now forward `signal` to the underlying query.

### Patch Changes

- f76883d: Forward `signal` through every GraphQL client method. Twelve methods on
  `GraphQLCoreClient` accepted an options object carrying `signal` but never passed it to the
  underlying query, so `AbortSignal` was silently ignored on `getObjects`, `listOwnedObjects`,
  `listCoins`, `getBalance`, `listBalances`, `getCoinMetadata`, `getTransaction`,
  `executeTransaction`, `simulateTransaction`, `getMoveFunction`, `verifyZkLoginSignature`, and
  `SuiGraphQLClient.listDynamicFields`.

  `getReferenceGasPrice` now accepts options on `GraphQLCoreClient` and on both top-level clients;
  it previously took no arguments at all, so callers had no way to pass a signal.

  `GraphQLCoreClient.getChainIdentifier` now races the caller's signal against its cached read, the
  same way the gRPC implementation does. The cached request itself stays uncancelled, since it is
  shared between callers, but each caller can stop waiting independently.

- f76883d: Fix cancellation for signals that were already aborted, and forward the caller's signal
  into MVR name resolution.

  `raceSignal` registered an `abort` listener without first checking `signal.aborted`. An `abort`
  event is not replayed for listeners added afterwards, so passing an already-aborted signal
  resolved normally instead of rejecting. This affected every cached read that races a signal,
  including `getChainIdentifier` on the gRPC and GraphQL clients.

  Methods that resolve an MVR name before querying now pass the caller's signal into that lookup, so
  aborting takes effect during name resolution rather than only afterwards. This covers
  `listOwnedObjects`, `listCoins`, `getBalance`, `getCoinMetadata`, and `getMoveFunction` on the
  GraphQL client, and `getCoinMetadata` and `getMoveFunction` on the deprecated JSON-RPC client.

- f76883d: Forward the caller's `signal` into MVR name resolution and the remaining request paths.
  `CoreClient.getDynamicObjectField` now passes it into the type resolution it performs before
  reading the field, matching the sibling `getDynamicField` path.

  On the deprecated JSON-RPC client, `listDynamicFields`, `verifyZkLoginSignature`, and
  `getMoveFunction` forward the signal to their underlying requests, `simulateTransaction` forwards
  it to the reference gas price lookup it performs while building, and `getChainIdentifier` races
  the signal against its cached read the way the gRPC and GraphQL clients do. Fifteen MVR lookups in
  `jsonRpc/client.ts` also went unsignalled, including the ones the Core `listCoins`, `getBalance`,
  and `listOwnedObjects` paths reach, so a stalled resolution delayed cancellation on those methods.

  One MVR call remains unsignalled by design: the named-packages transaction plugin, since
  `BuildTransactionOptions` carries no signal to forward.

- f76883d: Regenerate the GraphQL schema and `gql.tada` introspection types from upstream, picking
  up the new `ForwardingAddressRegistryCreateTransaction` system transaction variant on the
  `EndOfEpochTransactionKind` union. gRPC proto types were also regenerated and are unchanged.

## 2.24.0

### Minor Changes

- c5f452f: Add `resolveNameServiceAddress` to the Core, gRPC, and GraphQL client APIs for
  transport-agnostic SuiNS name-to-address resolution.

## 2.23.2

### Patch Changes

- dda3746: Fix `effects.gasObject` being populated with an invalid all-null object for transactions
  that have no gas object (system transactions, or transactions paying gas from an address balance).
  The gRPC transport and the JSON-RPC simulation path now return `null`, matching the declared
  `TransactionEffects` type and the BCS-based effects parsing used by the other code paths.

## 2.23.1

### Patch Changes

- 8c4b149: Update dependencies to versions that resolve security advisories: hono,
  @hono/node-server, next, postcss, and valibot

## 2.23.0

### Minor Changes

- f9bfbbf: Add `listTransactions` and `listEvents` core API methods for querying transactions and
  events with filters, pagination, and ordering. The methods behave identically across the gRPC,
  GraphQL, and JSON-RPC transports. The regenerated gRPC protos also add the new
  `SubscribeTransactions` and `SubscribeEvents` subscription APIs.

  The `TransactionKind` BCS schema exported from `@mysten/sui/bcs` now fully parses system
  transactions: the previously-unparseable placeholder variants (`ChangeEpoch`, `Genesis`,
  `ConsensusCommitPrologue`) have typed payloads, and the missing system variants
  (`AuthenticatorStateUpdate`, `EndOfEpochTransaction`, `RandomnessStateUpdate`,
  `ConsensusCommitPrologueV2`–`V4`, and `ProgrammableSystemTransaction`) were added. JSON-RPC
  `getTransaction` also no longer reports the genesis transaction's placeholder signature, matching
  the other transports.

- f9bfbbf: Enable gas selection in `core.simulateTransaction` for the gRPC and GraphQL clients when
  the transaction's gas payment is explicitly set to an empty list (`[]`). This ensures transactions
  paying gas from the sender's address balance are simulated with real gas selection rather than a
  mocked gas coin. Transactions with gas coins set are simulated as-is, and transactions without a
  gas payment keep the mocked gas coin behavior. The default can be overridden by passing
  `doGasSelection` to `simulateTransaction` on `SuiGrpcClient` and `SuiGraphQLClient`.

## 2.22.2

### Patch Changes

- c6e06f6: Resolve `tx.coin` and `tx.balance` cleanup before later transaction commands so coin
  intents remain compatible with Random-consuming Move calls.

## 2.22.1

### Patch Changes

- 5c0fa85: Set `ValidDuring` expiration when resolving transactions that explicitly use
  address-balance gas with an empty gas payment and preset gas budget.
- e890999: Extend zkLogin Poseidon hashing to support up to 64 inputs.
- e2dca59: Update zkLogin JWT length validation limit.

## 2.22.0

### Minor Changes

- 899d9e3: Add gRPC client transaction results that include protobuf JSON with
  `include: { protoJson: true }`.

## 2.21.0

### Minor Changes

- da78e18: Expose gRPC transaction response parsers for converting protobuf transaction responses
  into SDK Core transaction result shapes.

## 2.20.4

### Patch Changes

- 7333638: Deprecate JSON-RPC client APIs, transport APIs, and JSON-RPC-specific types. Migrate to
  `SuiGrpcClient` or `SuiGraphQLClient`.
- e77aa8d: Forward `AbortSignal` from `SuiGrpcClient` method options to the underlying gRPC
  requests. Previously methods like `listOwnedObjects` accepted a `signal` but never passed it
  through, so passing `signal` did not cancel the request. MVR
  (`resolveType`/`resolvePackage`/`resolve`) resolution is now also cancellable via the same signal.

## 2.20.3

### Patch Changes

- 5028c01: Fix kind-only transaction builds (`onlyTransactionKind: true`) that reference an owned
  object without a sender set (e.g. the seal use-case). The gRPC and GraphQL clients now disable
  simulation validation checks when resolving kind-only builds, so a transaction that would fail to
  simulate can still be serialized. Kind-only builds also no longer leak the dummy `0x0` sender used
  for resolution back into the transaction data, matching the JSON-RPC client's behavior.

## 2.20.2

### Patch Changes

- 36ab719: Fix pagination options being dropped on the unified core client.

  `GraphQLCoreClient.listBalances` now forwards the `limit` and `cursor` options to the underlying
  query (previously both were ignored, so it always returned the full, unpaginated list).
  `GrpcCoreClient.listCoins` now forwards `limit` as the request `pageSize` (previously only
  `cursor` was passed, so `limit` had no effect). This brings both methods in line with the other
  transports and list methods.

## 2.20.1

### Patch Changes

- 91c4ef5: Fix `CoinWithBalance` intent failing to build after a `toJSON`/`Transaction.from`
  round-trip. Serializing a transaction with `CoinWithBalance` as a supported intent turns the
  intent's `balance` into a string, which was not coerced back to a `bigint` on deserialization,
  causing `ValiError: Invalid type: Expected bigint` when building the restored transaction.

## 2.20.0

### Minor Changes

- 7452835: Add `ZkLoginSigner`, a transport- and provider-agnostic zkLogin signer. It wraps any
  ephemeral `Signer` and transforms its signatures into zkLogin signatures using the supplied proof
  `inputs` and `maxEpoch`:
  `new ZkLoginSigner({ ephemeralSigner, maxEpoch, inputs, legacyAddress })`. The address is derived
  from the proof; `legacyAddress` is a required boolean (consistent with `jwtToAddress`,
  `toZkLoginPublicIdentifier`, and the other zkLogin address APIs). Optionally pass `address` to
  validate the derived address (throws on mismatch) and `client` to make the derived public key able
  to verify signatures. Like other composite signers (e.g. `MultiSigSigner`), calling `sign()`
  directly throws — use `signTransaction` / `signPersonalMessage`.

  Also adds a read-only `legacyAddress` getter to `ZkLoginPublicIdentifier`.

## 2.19.0

### Minor Changes

- 2be98ce: Add `isValidSignature`, `isValidPersonalMessageSignature`, and
  `isValidTransactionSignature` to `@mysten/sui/verify` — boolean-returning siblings of the existing
  `verify*` functions, taking the same arguments. They return `false` for a malformed or invalid
  signature (or one that doesn't match a supplied `address`) instead of throwing, while still
  letting a genuine environmental failure during verification (e.g. a zkLogin JWK/epoch lookup)
  propagate. The `verify*` functions now delegate to these.

## 2.18.0

### Minor Changes

- b093d05: `Transaction.from` now accepts an optional `intentResolvers` option, a map of intent
  names to resolvers. This lets you synchronously copy a transaction that still contains unresolved
  custom intents without first awaiting `prepareForSerialization`. Built-in intents (such as
  `CoinWithBalance`) continue to be handled automatically.
- bbf63cb: Updated dependencies

### Patch Changes

- 4ca4c66: zkLogin: `genAddressSeed` now rejects key claim name, value, or aud that contain a JSON
  escape (`"`, `\`, or a control character).
- Updated dependencies [bbf63cb]
  - @mysten/bcs@2.1.0
  - @mysten/utils@0.4.0

## 2.17.0

### Minor Changes

- 521ec28: Regenerate gRPC, GraphQL, and JSON-RPC types from upstream sources, and add a
  `ForkingService` gRPC client for use against `sui-fork` instances.
  - gRPC: `AccumulatorWrite` splits the old `value` field into `integerValue` / `integerTuple` /
    `eventDigestValue` (authenticated events), with a new `EventDigestEntry` message and
    `AccumulatorValue` enum.
  - GraphQL: new `verifySignature` query (deprecates `verifyZkLoginSignature`), `IntentScope` enum,
    `SignatureVerifyResult` type, `digest` arg on `Query.checkpoint`, and `version` field on
    `TransactionEffects`.
  - JSON-RPC: regenerated; `DisplayFieldsResponse.data` override from #993 is preserved.
  - `SuiGrpcClient` now exposes a `forkingService` member built from
    `sui/forking/v1alpha/forking_service.proto` (pulled from the `sui` repo, since it is not
    mirrored in `sui-apis`). The service is admin-only and works only against `sui-fork` instances;
    it serves on the same host/port as the regular Sui gRPC services on a fork.

## 2.16.3

### Patch Changes

- 5900ad5: Always pass a `ValidDuring` expiration as a simulate-only override when the resolver has
  to compute a gas budget and the caller hasn't set an expiration. The simulate inside
  `setGasBudget` runs with `payment: []`, and the validator's replay-protection check rejects
  payment-less transactions that lack both a `ValidDuring` expiration and an address-owned input.
  Previously this affected gasless / free-tier PTBs over JSON-RPC ("Transactions must either have
  address-owned inputs, or a ValidDuring expiration with at most two epochs of validity"); it also
  affects any PTB whose only inputs are shared objects, pure args, or balance withdrawals. The
  override is scoped to the simulate request — the final transaction's expiration is unchanged.

## 2.16.2

### Patch Changes

- f7de3e5: Restore docs in published tarballs.
- Updated dependencies [f7de3e5]
  - @mysten/bcs@2.0.5
  - @mysten/utils@0.3.3

## 2.16.1

### Patch Changes

- 9e067cf: Validate the new per-package release flow end-to-end across every public @mysten package.
  No functional changes — empty patch bump to force the orchestrator to dispatch every
  release-<pkg>.yml workflow with `dry_run=false` so each package publishes via OIDC trusted
  publishing.
- Updated dependencies [9e067cf]
  - @mysten/bcs@2.0.4
  - @mysten/utils@0.3.2

## 2.16.0

### Minor Changes

- 6adc085: Add `parseToUnits` and `parseToMist` balance parsing utilities using pure bigint
  arithmetic.

### Patch Changes

- b1bf49a: Fix `extractMvrTypes` and `replaceMvrNames` to handle vector and primitive type
  parameters. Previously, these functions passed all string type parameters directly to
  `parseStructTag`, which produced corrupted results for vector types (e.g.,
  `vector<@mvr/demo::baz::Qux>`) and threw on primitives (e.g., `u8`). Vector types are now
  unwrapped and recursed into, and primitive types are passed through unchanged.

## 2.15.0

### Minor Changes

- 43b2670: Re-export `GrpcWebFetchTransport`, `GrpcWebOptions`, and `RpcTransport` from
  `@mysten/sui/grpc` so users can configure custom transports without adding `@protobuf-ts/*` as
  direct dependencies.

### Patch Changes

- ef0b8a7: Error when mixing SUI CoinWithBalance intents that use the gas coin with ones that set
  useGasCoin: false in the same transaction, preventing potential double-counting of address
  balance.

## 2.14.1

### Patch Changes

- 2d57e9c: Fix `normalizeStructTag` to reject top-level vector type strings with a clear error.
  Previously, calling `normalizeStructTag('vector<0x2::sui::SUI>')` would produce a corrupted result
  because the vector string was passed directly to `parseStructTag`, which misinterpreted it. The
  function now throws an error directing callers to use `normalizeTypeTag` instead.
- a3f2b49: Remove coin reservation feature flag check from core resolver

## 2.14.0

### Minor Changes

- d0a401e: Update `Display.output` type from `Record<string, string>` to `Record<string, unknown>`
  to match actual API behavior. Display v2 templates can produce structured JSON values (objects,
  arrays) for fields that reference non-string Move types or use the `:json` transform. This affects
  the core client type, the JSON-RPC `DisplayFieldsResponse` type, and all three transport
  implementations (gRPC, GraphQL, JSON-RPC).

## 2.13.4

### Patch Changes

- 2f76ba2: Revert removal of coin reservation feature flag check in core resolver

## 2.13.3

### Patch Changes

- 3324a93: Remove `enable_coin_reservation_obj_refs` feature flag check from core resolver. Coin
  reservation refs are now created whenever address balance is non-zero, removing the need for the
  `getProtocolConfig` call during transaction building.

## 2.13.2

### Patch Changes

- 0819c73: Fix JSON-RPC `defaultNameServiceName` returning `undefined` instead of `null` when no
  name is found.
- 8491b8e: Fix `parseStructTag` to reject malformed inputs: empty address/module/name components
  (e.g. `::foo::Bar`) and trailing content after type parameters (e.g. `Coin<u8>GARBAGE`).

## 2.13.1

### Patch Changes

- 82c2386: Fix JSON-RPC simulateTransaction includes when dryRun fails for non-public functions with
  checksEnabled: false. balanceChanges and objectTypes no longer return incorrect data from failed
  dryRun, and the transaction include no longer crashes for unbuilt Transaction objects.

## 2.13.0

### Minor Changes

- 329350a: Add `tx.coin()` and `tx.balance()` methods and rewrite CoinWithBalance intent resolution.
  - `tx.coin({ type, balance })` — produces a `Coin<T>` of the requested balance, sourced from owned
    coins and gas
  - `tx.balance({ type, balance })` — produces a `Balance<T>` of the requested balance, sourced from
    address balance or owned coins
  - When balance intents are used, the merged pool remainder is converted to Balance and returned to
    the sender's address balance via `send_funds`
  - Multiple intents of the same coin type are now resolved with a single combined `SplitCoins`
    instead of per-intent splits

- 3c83909: Optimize transaction resolver to parallelize independent network requests (system state,
  balance, coins, protocol config) and add coin reservation compat mode for address balance gas
  payment when `coin_reservation` feature flag is enabled.

## 2.12.1

### Patch Changes

- f9067d5: Fix JSON-RPC `simulateTransaction` failing when passed a Transaction instance with
  unresolved object inputs

## 2.12.0

### Minor Changes

- bfeff69: Add `checksEnabled` option to `simulateTransaction` to allow disabling transaction
  validation checks during simulation, enabling inspection of non-public/non-entry Move functions.

## 2.11.0

### Minor Changes

- 319aae1: Remove WebSocket client and streaming subscription APIs from the JSON-RPC transport. The
  `subscribe` method, `WebSocketConstructor` option, `websocket` option,
  `JsonRpcTransportSubscribeOptions` type, and `Unsubscribe` type have been removed from the public
  API.

## 2.10.0

### Minor Changes

- 78a577b: Add `getProtocolConfig()` Core API method returning protocol version, feature flags, and
  config attributes.

### Patch Changes

- 2ee1a2a: Improve `waitForTransaction` polling with schedule-based timing tuned to actual indexing
  latency. Default schedule polls at 0, 300, 600, 1500, 3500ms then every 2s. Add `pollSchedule`
  option for custom absolute-time schedules.

## 2.9.1

### Patch Changes

- 8835d80: Only set ValidDuring expiration when there are no versioned objects in transaction

## 2.9.0

### Minor Changes

- c769abb: Add `SUI_COIN_REGISTRY_OBJECT_ID` constant

## 2.8.0

### Minor Changes

- e51dc5d: Add credentialId support to PasskeyKeypair for targeted credential selection during
  signing

### Patch Changes

- 43e69f8: Add embedded LLM-friendly docs to published packages
- Updated dependencies [43e69f8]
  - @mysten/bcs@2.0.3

## 2.7.0

### Minor Changes

- 2faaf69: Add `include: { display: true }` support to `getObject`, `getObjects`, and
  `listOwnedObjects` across all three transports (gRPC, GraphQL, JSON-RPC). Returns a `Display`
  object with `output` and `errors` fields when a Display template exists for the object type, or
  `null` when no template is registered.

## 2.6.0

### Minor Changes

- 903eecc: Add `childId` to `getDynamicField` response for dynamic object fields.
- e33fea3: Add `json` field to event data in transaction responses. When `events: true` is included,
  each event now contains a `json` field with the JSON representation of the event's Move struct
  data (or `null` if unavailable). Supported across all three transports (gRPC, GraphQL, JSON-RPC).
- 903eecc: Add `include: { value: true }` option to `listDynamicFields` on `SuiGrpcClient` and
  `SuiGraphQLClient` to optionally return the field values

### Patch Changes

- e33fea3: Fix gas payment resolution to check sender's address balance when sender is their own gas
  payer. Previously, address balance was only checked for sponsored transactions, causing "No valid
  gas coins found" errors for accounts with sufficient address balance but no coin objects.
- 903eecc: Fix IDE autocomplete for `include` option in client and client.core methods
- 903eecc: Update GraphQL schema and remove references to dropped `SimulationResult.error` and
  `ExecutionResult.errors` fields

## 2.5.1

### Patch Changes

- e8f985e: Fix duplicate `storageCost` in `ParallelTransactionExecutor` gas calculation, which was
  double-counting storage costs.

## 2.5.0

### Minor Changes

- 1c97aa2: Add childId for listDyanamicFields response and fix name encoding for dynamic field
  objects

### Patch Changes

- 9ab9a50: Fix `parseTypeTag` to correctly handle vector type parameters containing struct types
  (e.g. `vector<0x2::sui::SUI>`). Previously, the `::` inside the vector's type parameter caused the
  entire vector to be incorrectly parsed as a struct tag. Also reject malformed vector inputs like
  `vector<>` (empty type parameter) and `vector<u8` (missing closing bracket).

## 2.4.0

### Minor Changes

- 5270eaf: Add `isValidStructTag` validation utility. `isValidNamedType` now also validates the full
  struct tag structure (completing the TODO that previously returned `true` unconditionally).

## 2.3.2

### Patch Changes

- 99d1e00: Add default export condition
- Updated dependencies [99d1e00]
  - @mysten/utils@0.3.1
  - @mysten/bcs@2.0.2

## 2.3.1

### Patch Changes

- 265ec25: Add `isPreparedForSerialization` method to Transaction class for checking if a
  transaction is ready for JSON serialization. Update `Transaction.from` to validate that
  transactions are prepared before copying and automatically register the CoinWithBalance intent
  resolver when needed.

## 2.3.0

### Minor Changes

- 724a13a: Improve handling of clever errors during simulation

### Patch Changes

- fcbf952: Fix `$extend` chaining so that `client.$extend(sdk1()).$extend(sdk2())` works correctly.
  Previously, the second `$extend` call would lose the extensions from the first call.

## 2.2.0

### Minor Changes

- 6125fbd: Add getCoinMetadata to core api

## 2.1.0

### Minor Changes

- f950118: Use a Proxy for client extensions

## 2.0.1

### Patch Changes

- Updated dependencies [339d1e0]
  - @mysten/utils@0.3.0
  - @mysten/bcs@2.0.1

## 2.0.0

### Major Changes

- e00788c: Align BCS Object and Effects schemas exactly with Rust implementation

  **Breaking Changes:**
  - **ExecutionStatus**: Renamed variant `Failed` → `Failure` to match Rust implementation
  - **UnchangedSharedKind**: Renamed to `UnchangedConsensusKind` and removed obsolete variants
    (`MutateDeleted`, `ReadDeleted`)
  - **ExecutionCancelledDueToSharedObjectCongestion**: Fixed field name from `congestedObjects` to
    `congested_objects` (snake_case)
  - Renamed BCS Owner enum variant: `ConsensusV2` → `ConsensusAddressOwner`
  - Renamed Data enum variant: `data.MoveObject` → `data.Move`
  - Renamed exported schema: `ObjectBcs` → `bcs.Object`
  - Renamed TransactionEffectsV2 field: `unchangedSharedObjects` → `unchangedConsensusObjects`

  **New Error Variants Added:**

  ExecutionFailureStatus:
  - `MoveVectorElemTooBig`
  - `MoveRawValueTooBig`
  - `InvalidLinkage`
  - `InsufficientBalanceForWithdraw`
  - `NonExclusiveWriteInputObjectModified`

  CommandArgumentError:
  - `InvalidArgumentArity`
  - `InvalidTransferObject`
  - `InvalidMakeMoveVecNonObjectArgument`
  - `ArgumentWithoutValue`
  - `CannotMoveBorrowedValue`
  - `CannotWriteToExtendedReference`
  - `InvalidReferenceArgument`

  **New Types:**
  - Added complete Object BCS schema matching Rust's ObjectInner
  - Added `MovePackage` type for package objects
  - Added `TypeOrigin` for tracking type definitions
  - Added `UpgradeInfo` for package upgrade tracking
  - Added `Data.Package` variant (was missing)
  - Added accumulator types: `AccumulatorWriteV1`, `AccumulatorAddress`, `AccumulatorOperation`,
    `AccumulatorValue`
  - Added `ObjectOut.AccumulatorWriteV1` variant
  - Added UnchangedConsensusKind variants: `MutateConsensusStreamEnded`, `ReadConsensusStreamEnded`,
    `Cancelled`, `PerEpochConfig`
  - Moved all Object BCS definitions from separate file into main bcs.ts

  **Migration Guide:**

  ```typescript
  // ExecutionStatus variant name change
  // Before
  if (effects.status.$kind === 'Success') { ... }
  const error = effects.status.Failed.error;

  // After
  if (effects.status.$kind === 'Success') { ... }
  const error = effects.status.Failure.error;

  // UnchangedSharedKind → UnchangedConsensusKind
  // Before
  effects.unchangedSharedObjects.forEach(([id, obj]) => {
      if (obj.$kind === 'MutateDeleted') { ... }
  });

  // After
  effects.unchangedConsensusObjects.forEach(([id, obj]) => {
      if (obj.$kind === 'MutateConsensusStreamEnded') { ... }
  });
  ```

- e00788c: Consolidate GraphQL schema exports into a single version:
  - Removed versioned schema exports: `@mysten/sui/graphql/schemas/2024.1`,
    `@mysten/sui/graphql/schemas/2024.4`, `@mysten/sui/graphql/schemas/latest`
  - Added single unified schema export: `@mysten/sui/graphql/schema`
  - The SDK now tracks only the latest mainnet GraphQL schema version

  See the migration guide for updating your code to use the new export

- e00788c: Rename `Commands` export to `TransactionCommands` to fix ESM resolution for React Native
- e00788c: Remove default client used for verifying zklogin signatures
- e00788c: `network` is now a required option on SuiGraphQLClient and SuiJsonRpcClient
- e00788c: Make legacyAddress parameter in all methods to reduce confusion and inconsistency around
  default values
- e00788c: Remove named-packages plugin and global plugin registry APIs. MVR resolution is now built
  directly into the transaction resolution process, making the plugin-based approach obsolete.

  **Removed from @mysten/sui:**
  - `namedPackagesPlugin` function
  - `NamedPackagesPluginOptions` type
  - `Transaction.registerGlobalSerializationPlugin()` static method
  - `Transaction.unregisterGlobalSerializationPlugin()` static method
  - `Transaction.registerGlobalBuildPlugin()` static method
  - `Transaction.unregisterGlobalBuildPlugin()` static method
  - Global plugin registry system

  **Changed:**
  - MVR name resolution (`.move` names) now happens automatically during transaction building for
    all clients (JSON-RPC and gRPC)
  - No manual plugin registration is required - MVR resolution is integrated into the standard
    transaction resolution flow

- e00788c: Remove SuiClient exports from @mysten/sui/client

  BREAKING CHANGE: All exports from `@mysten/sui/client` have been removed. Use
  `@mysten/sui/jsonRpc` instead:
  - `SuiClient` -> `SuiJsonRpcClient`
  - `SuiClientOptions` -> `SuiJsonRpcClientOptions`
  - `isSuiClient` -> `isSuiJsonRpcClient`
  - `SuiTransport` -> `JsonRpcTransport`
  - `getFullnodeUrl` -> `getJsonRpcFullnodeUrl`

  Migration example:

  ```ts
  // Before
  import { SuiClient, getFullnodeUrl } from '@mysten/sui/client';
  const client = new SuiClient({ url: getFullnodeUrl('devnet'), network: 'devnet' });

  // After
  import { SuiJsonRpcClient, getJsonRpcFullnodeUrl } from '@mysten/sui/jsonRpc';
  const client = new SuiJsonRpcClient({ url: getJsonRpcFullnodeUrl('devnet'), network: 'devnet' });
  ```

- e00788c: Remove deprecated exports and properties:
  - Removed `fromB64`, `toB64`, `fromHEX`, `toHEX` exports from utils (use `fromBase64`, `toBase64`,
    `fromHex`, `toHex` instead)
  - Removed `schema` property from `ParsedKeypair` (use `scheme` instead)
  - Removed `requestType` parameter from `executeTransactionBlock`
  - Removed deprecated faucet methods: `requestSuiFromFaucetV0`, `requestSuiFromFaucetV1`,
    `getFaucetRequestStatus` (use `requestSuiFromFaucetV2` instead)
  - Removed deprecated subscription methods: `subscribeEvent`, `subscribeTransaction`
  - Removed `blockData` property from Transaction class (use `getData()` instead)
  - Removed `gasConfig` property from TransactionDataBuilder (use `gasData` instead)
  - Removed `NamedPackagesPluginCache` type export (use `NamedPackagesOverrides` instead)
  - Removed unnamed plugin registration methods from Transaction class

- e00788c: Stabilize experimental client API by moving it from `@mysten/sui/experimental` to
  `@mysten/sui/client`:
  - Moved client implementation from `src/experimental/` to `src/client/`
  - Removed `Experimental_` prefix from all client types and classes
  - Updated all internal packages to use the new stable API

  Breaking changes:
  - `@mysten/sui/experimental` module has been removed
  - All `Experimental_` prefixed types/classes have been renamed (e.g., `Experimental_CoreClient` →
    `CoreClient`)
  - Client types namespace changed from `Experimental_SuiClientTypes` to `SuiClientTypes`

### Minor Changes

- e00788c: Transactions now default the expiration to the current epoch + 1 using `ValidDuring`
- e00788c: Update transaction executor APIs to accept `ClientWithCoreApi` for gRPC, GraphQL, and
  JSON-RPC compatibility.

  **Breaking Changes:**
  - `CachingTransactionExecutor`, `SerialTransactionExecutor`, and `ParallelTransactionExecutor` now
    accept any client implementing `ClientWithCoreApi` instead of requiring `SuiJsonRpcClient`
  - The `executeTransaction()` return type changed: `data` property renamed to `result` and uses
    core API types (`SuiClientTypes.TransactionResult`)
  - The second parameter of `executeTransaction()` changed from JSON-RPC options to core API
    `include` options

### Patch Changes

- Updated dependencies [e00788c]
- Updated dependencies [e00788c]
  - @mysten/bcs@2.0.0

## 1.45.2

### Patch Changes

- 29e8b92: Fix available commands check after resolving intents

## 1.45.1

### Patch Changes

- e3811f1: update valibot

## 1.45.0

### Minor Changes

- 88bdbac: Add TranasctionData.insertTransaction method

## 1.44.0

### Minor Changes

- 44d9b4f: Update GraphQL client to use beta schema"

## 1.43.2

### Patch Changes

- Updated dependencies [89fa2dc]
  - @mysten/bcs@1.9.2

## 1.43.1

### Patch Changes

- Updated dependencies [a37829f]
  - @mysten/bcs@1.9.1

## 1.43.0

### Minor Changes

- f3b19a7: Use bcs.byteVector and bcs.bytes instead of bcs.vector(bcs.u8()) and bcs.fixedArrray(n,
  bcs.u8()) to improve performance
- bf9f85c: deprecate asClientExtension methods

### Patch Changes

- Updated dependencies [f3b19a7]
- Updated dependencies [f3b19a7]
  - @mysten/bcs@1.9.0

## 1.42.0

### Minor Changes

- 98c8a27: Update grpc to rc

## 1.41.0

### Minor Changes

- d554cd2: Add new @mysten/sui/jsonRpc export
- 04fcfbc: Add GRPC client

### Patch Changes

- Updated dependencies [a17c337]
  - @mysten/bcs@1.8.1

## 1.40.0

### Minor Changes

- f5fc0c0: Update Transaction.from to improve parsing Transaction instances from other SDK versions

## 1.39.1

### Patch Changes

- a9f9035: Added previousTransaction to GetDynamicFieldResponse

## 1.39.0

### Minor Changes

- ca92487: Add mvr support to more core API methods
- 5ab3c0a: Update graphql schema and add getMoveFunction to core client API

## 1.38.0

### Minor Changes

- ea1ac70: Update dependencies and improve support for typescript 5.9

### Patch Changes

- 3c1741f: Adds `deriveObjectID` helper to calculate `derived_object` addresses.
- Updated dependencies [ea1ac70]
  - @mysten/utils@0.2.0
  - @mysten/bcs@1.8.0

## 1.37.6

### Patch Changes

- c689b98: Fix tx.object.random and tx.object.denyList helpers
- 5b9ff1a: Lock version of poseidon-lite used

## 1.37.5

### Patch Changes

- 3980d04: Fix bad transaction state after transaction building fails

## 1.37.4

### Patch Changes

- 6b03e57: Fix remaining balance check in ParallelExecutor

## 1.37.3

### Patch Changes

- 8ff1471: Fix system objects to avoid unnecessary network calls
  - Clock (0x6) and Random (0x8) now return fully resolved SharedObject references with mutable:
    false
  - System (0x5) and DenyList (0x403) now accept optional `mutable` parameter:
    - When undefined, returns UnresolvedObject with initialSharedVersion for backward compatibility
    - When explicitly set, returns SharedObjectRef with the specified mutability
  - Improves transaction building performance by avoiding unnecessary network lookups

  Fixes #424

## 1.37.2

### Patch Changes

- 660377c: Mark type-only exports as being type-only so that bundlers do not attempt to bundle empty
  files.

## 1.37.1

### Patch Changes

- Updated dependencies [33230ed]
- Updated dependencies [33230ed]
- Updated dependencies [33230ed]
  - @mysten/bcs@1.7.0

## 1.37.0

### Minor Changes

- 72168f0: handle transfer of party objects through ptb command

## 1.36.2

### Patch Changes

- 44354ab: Fix tx.pure return type when used with a typename

## 1.36.1

### Patch Changes

- c76ddc5: passkey: add it to multisig

## 1.36.0

### Minor Changes

- 783bb9e: make verifyZkLoginSignature a required part of the core api
- 783bb9e: Add ConsensusAddressOwner support
- 5cbbb21: Add default mvr urls

### Patch Changes

- Updated dependencies [1c4a82d]
  - @mysten/utils@0.1.1
  - @mysten/bcs@1.6.4

## 1.35.0

### Minor Changes

- 888afe6: Run mvr plugin during serialization instead of build

## 1.34.0

### Minor Changes

- 3fb7a83: Fix transaction resolution when transactions are built with clients from older SDK
  versions

## 1.33.0

### Minor Changes

- a00522b: Add mvr APIs to core client

### Patch Changes

- Updated dependencies [a00522b]
  - @mysten/utils@0.1.0
  - @mysten/bcs@1.6.3

## 1.32.0

### Minor Changes

- 6b7deb8: Defer resolution of object contents in core api methods

## 1.31.0

### Minor Changes

- 1ff4e57: Add `resolveNameServiceNames` to the core client
- 550e2e3: Add tx.isFullyResolved method that checks if all transaction data has been resolved
- 550e2e3: Added option digest to TransactionDataV2 for transaction data that has been fully
  resolved

## 1.30.5

### Patch Changes

- 5bd6ca3: Fix graphql get object for package

## 1.30.4

### Patch Changes

- 5dce590: fix epoch in experimental core api
- 4a5aef6: Update thunk results after build

## 1.30.3

### Patch Changes

- 4457f10: Fix adding references to existing results to Transaction restored from bytes or json
- bb7c03a: Update dependencies
- Updated dependencies [bb7c03a]
  - @mysten/utils@0.0.1
  - @mysten/bcs@1.6.2

## 1.30.2

### Patch Changes

- b265f7e: Fix mutating transactions after building or restoring from Transaction.from

## 1.30.1

### Patch Changes

- ec519fc: Deprecate schema on `ParsedKeypair` returned by `decodeSuiPrivateKey` which should have
  always been called `scheme`

## 1.30.0

### Minor Changes

- 2456052: Add signAndExecuteTransaction to Signer class
- 2456052: Add `address` option to to publicKeyFromRawBytes that verifies the expected address and
  disambiguates legacy vs non legacy versions of zklogin public addresses
- 2456052: Added fromBytes static method to ZkLoginPublicIdentifier
- 2456052: Use new core API for transaction resolution
- 2456052: defer objectTypes in core API and add parsed transaction representation

### Patch Changes

- 5264038: expose ZkLoginCompatibleClient, use ZkLoginCompatibleClient for SessionKey constructor

## 1.29.1

### Patch Changes

- Updated dependencies [7e1c525]
  - @mysten/bcs@1.6.1

## 1.29.0

### Minor Changes

- 7d66a32: Add support for async thunks inn tx.add
- eb91fba: memoize tx.add calls to avoid accidental duplicate inputs and commands in transactions
- 19a8045: Add verifyZkLoginSignature to core API and support SuiClient in verifySignature methods

## 1.28.2

### Patch Changes

- 9a94aea: Add client.core.getObject method for fetching single objects

## 1.28.1

### Patch Changes

- 3cd4e53: Fix coinWithBalance with a 0 balance when using a gas coin

## 1.28.0

### Minor Changes

- 2705dc8: Added a requestSuiFromFaucetV2 and added a deprecation comment on the previous
  requestSuiFromFaucetV0, V1, and status.

## 1.27.1

### Patch Changes

- 5cea435: Allow coinWithBalance return value to be used in multiple commands

## 1.27.0

### Minor Changes

- 4d13ef8: Add abort signals to all SuiClient methods
- 4d13ef8: Add effects parsing and dynamic field queries to experimental core client

## 1.26.1

### Patch Changes

- 7ba32a4: update dependencies
- Updated dependencies [7ba32a4]
- Updated dependencies [c3a788c]
  - @mysten/bcs@1.6.0

## 1.26.0

### Minor Changes

- 906dd14: Parallel Executor: add additional signatures

## 1.25.0

### Minor Changes

- e8b5d04: Update NamedPackagesPlugin to use the new MVR API and support single-types in the cache

## 1.24.0

### Minor Changes

- cf3d12d: Update json rpc types

## 1.23.0

### Minor Changes

- 8baac61: remove jose dependency

### Patch Changes

- 8baac61: Add check for malformed google iss in toZkLoginPublicIdentifier

## 1.22.0

### Minor Changes

- 03975f4: replace bs58 and bech32 packages with @scure/base

### Patch Changes

- Updated dependencies [03975f4]
  - @mysten/bcs@1.5.0

## 1.21.2

### Patch Changes

- Updated dependencies [95b1ea5]
  - @mysten/bcs@1.4.0

## 1.21.1

### Patch Changes

- Updated dependencies [10e2724]
  - @mysten/bcs@1.3.0

## 1.21.0

### Minor Changes

- 3d8a0d9: expose `pureBcsSchemaFromTypeName` utility

### Patch Changes

- 20a5aaa: remove dependency on deprecate webauthn types

## 1.20.0

### Minor Changes

- 827a200: add recover passkey option to sdk

## 1.19.0

### Minor Changes

- 539168a: expose isArgument util from @mysten/sui/transactions

### Patch Changes

- c39f32f: Reduce number of imports required when importing keypairs

## 1.18.1

### Patch Changes

- 7abd243: Update repo links
- Updated dependencies [7abd243]
  - @mysten/bcs@1.2.1

## 1.18.0

### Minor Changes

- 4f012b9: Improve typing for the return type of splitCoins and update the splitCoins result type to
  have a concrete size
- 85bd9e4: Add a new `address` options on methods that verify signatures that ensures the signature
  is valid for the provided address
- 5e3709d: remove dependency on tweetnacl
- b2928a9: Update generated openrpc types which removes deprecated/non-functional filters for events
- 85bd9e4: Add a new `publicKey.verifyAddress` method on PublicKey instances
- a872b97: Add `latest` as an exported graphql schema

### Patch Changes

- dc0e21e: Remove duplicate applyEffects in serial transaction executor

## 1.17.0

### Minor Changes

- 20af12d: add passkey sdk

## 1.16.2

### Patch Changes

- 100207f: Fixes replacements on `namedPackagesPlugin` to only replace the package target if it is a
  mvr name.

## 1.16.1

### Patch Changes

- Updated dependencies [ad24b95]
  - @mysten/bcs@1.2.0

## 1.16.0

### Minor Changes

- ec2dc7f: Add legacyAddress flag to zklogin methods that generate addresses
- ec2dc7f: All functionality from `@mysten/zklogin` has been moved to `@mysten/sui/zklogin`

  For most methods, simply replace the `@mysten/zklogin` import with `@mysten/sui/zklogin`

  2 Methods require one small additional change:

  `computeZkLoginAddress` and `jwtToAddress` have new `legacyAddress` flags which must be set to
  true for backwards compatibility:

  ```diff
  - import { computeZkLoginAddress, jwtToAddress } from '@mysten/zklogin';
  + import { computeZkLoginAddress, jwtToAddress } from '@mysten/sui/zklogin';

    const address = jwtToAddress(
     jwtAsString,
     salt,
  +  true
    );
    const address = computeZkLoginAddress({
  	claimName,
  	claimValue,
  	iss,
  	aud,
  	userSalt: BigInt(salt),
  +	legacyAddress: true,
    });
  ```

## 1.15.1

### Patch Changes

- Updated dependencies [1dd7713]
  - @mysten/bcs@1.1.1

## 1.15.0

### Minor Changes

- 6460e45: Adding back 'Client-Request-Method' header

## 1.14.4

### Patch Changes

- 938fb6e: fix bug in object cache's applyEffects method that doesn't correctly await cache deletes

## 1.14.3

### Patch Changes

- d5a23d7: Add tx.object.option for creatnig object options in transaction builder

## 1.14.2

### Patch Changes

- e7bc63e: Allow 0 amounts with `coinWithBalance` intent when the wallet has no coin objects of the
  required type.

## 1.14.1

### Patch Changes

- 69ef100: revert adding client-request-method header

## 1.14.0

### Minor Changes

- c24814b: Adds a custom header; 'Client-Request-Method' which will contain the method name used in
  each outgoing jsonrpc request

## 1.13.0

### Minor Changes

- 477d2a4: Add new errors to ExecutionFailureStatus enum

## 1.12.0

### Minor Changes

- 5436a90: Update GraphQL schemas
- 5436a90: add deriveDynamicFieldID util

## 1.11.0

### Minor Changes

- 489f421: Updated hex, base64, and base58 utility names for better consistency

  All existing methods will continue to work, but the following methods have been deprecated and
  replaced with methods with improved names:
  - `toHEX` -> `toHEX`
  - `fromHEX` -> `fromHex`
  - `toB64` -> `toBase64`
  - `fromB64` -> `fromBase64`
  - `toB58` -> `toBase58`
  - `fromB58` -> `fromBase58`

- 489f421: support Bech32 secrets in the Keypair.fromSecretKey methods

### Patch Changes

- Updated dependencies [489f421]
  - @mysten/bcs@1.1.0

## 1.10.0

### Minor Changes

- 830b8d8: Introduce new naming scheme for named packages plugin

## 1.9.0

### Minor Changes

- 2c96b06: Adds experimental named packages plugin
- 1fd22cc: Require name to register global transaction plugins

## 1.8.0

### Minor Changes

- 569511a: Add data to result of executeTransaction methods on Transaction executor classes

## 1.7.0

### Minor Changes

- 143cd9d: Add new tx.object methods for defining inputs for well known object ids:
  - `tx.object.system()`: `0x5`
  - `tx.object.clock()`: `0x6`
  - `tx.object.random()`: `0x8`
  - `tx.object.denyList()`: `0x403`

- 4019dd7: Add default budget to transactions executed through the SerialTransactionExecutor class
- 4019dd7: Add options argument to executeTransaction methods on transaction executor classes
- 00a974d: Add global registry for transaction plugins

### Patch Changes

- 4357ac6: Add options argument to verifyTransactionSignature

## 1.6.0

### Minor Changes

- a3e32fe: `WaitForLocalExecution` now waits using client.waitForTransaction rather than sending
  requestType to the RPC node. This change will preserve readAfterWrite consistency when local
  execution is removed from fullnodes, at the cost of more network requests and higher latency.

## 1.5.0

### Minor Changes

- 0851b31: Deprecate requestType option when executing transactions

### Patch Changes

- f37b3c2: Add PerEpochConfig and Cancelled to UnchangedSharedKind
- Updated dependencies [f37b3c2]
  - @mysten/bcs@1.0.4

## 1.4.0

### Minor Changes

- 4419234: Add setGasBudgetIfNotSet helper to Transaction class

## 1.3.1

### Patch Changes

- a45f461: Shared objects passed to MakeMoveVec, MergeCoins, and SplitCoin are now marked as mutable

## 1.3.0

### Minor Changes

- 086b2bc: Add waitForLastTransaction methods to all executor classes
- cdedf69: Add Argument helpers for constructing transaction arguments without a Transaction
  instance
- beed646: Add tx.pure.vector and tx.pure.option methods

### Patch Changes

- 7fc464a: Remove unique symbols from types to improve compatability between version
- 0fb0628: Mark subscription methods as deprecated.
- 0f27a97: Update dependencies
- Updated dependencies [7fc464a]
- Updated dependencies [0f27a97]
  - @mysten/bcs@1.0.3

## 1.2.1

### Patch Changes

- 06a900c1ab: Fix nonce generation inconsistency
- 45877014d1: Improve return type when passing functions to tx.add
- 87d6f75403: Parallel executor now only re-uses gasCoins if the gas coin is only used for gas

## 1.2.0

### Minor Changes

- fef99d377f: Update parallel executor class to handle gasPrice and budgeting to remove extra rpc
  calls during execution"

## 1.1.2

### Patch Changes

- 0dfff33b95: Fix bug that prevents coinWithBalance intent from being resolved

## 1.1.1

### Patch Changes

- 101f1ff4b8: Fix coinWithBalance when passing balance using a number instead of a bigint

## 1.1.0

### Minor Changes

- bae8f9683c: Remove address from parseSerializedSignature

## 1.0.5

### Patch Changes

- 369b924343: Fix serializing bcs<u8> inputs from pure strings in v1 json
- Updated dependencies [369b924343]
  - @mysten/bcs@1.0.2

## 1.0.4

### Patch Changes

- f1e828f557: Export types needed for defining Transaction plugins
- Updated dependencies [f1e828f557]
  - @mysten/bcs@1.0.1

## 1.0.3

### Patch Changes

- 1f20580841: Fix parsing of object refs from v1 json

## 1.0.2

### Patch Changes

- f0a839f874: Fix serialization bug when converting object inputs to v1 JSON

## 1.0.1

### Patch Changes

- 6fc6235984: Fix parsing of struct tags

## 1.0.0

### Major Changes

- a92b03de42: The Typescript SDK has been renamed to `@mysten/sui` and includes many new features
  and breaking changes. See the
  [full migration guide](https://sdk.mystenlabs.com/sui/migrations/sui-1.0) for details on how to
  upgrade.

### Patch Changes

- ebdfe7cf21: Add support for more JSON RPC error codes
- Updated dependencies [a92b03de42]
  - @mysten/bcs@1.0.0

## 0.54.1

### Patch Changes

- 99b112178c: Fix gql.tada dependency issue

## 0.54.0

### Minor Changes

- b7f673dbd9: Update versioned graphql schema imports

### Patch Changes

- 123b42c75c: Only accept 1 keypair on getSigner method of MultiSigPubKey

## 0.53.0

### Minor Changes

- 774bfb41a8: Add MultiSigSigner class to simplify multisig signing

## 0.52.0

### Minor Changes

- 929db4976a: Add normalizeSuiNSName and isValidSuiNSName utils, and add a format option to
  SuiClient.resolveNameServiceNames

## 0.51.2

### Patch Changes

- b4ecdb5860: Fix fetch being incorrectly bound to GraphQL client

## 0.51.1

### Patch Changes

- 6984dd1e38: Update gql.tada and add type definitions for custom scalars

## 0.51.0

### Minor Changes

- 0cafa94027: Remove deprecated types directory

## 0.50.1

### Patch Changes

- 4830361fa4: Updated typescript version
- Updated dependencies [4830361fa4]
  - @mysten/bcs@0.11.1

## 0.50.0

### Minor Changes

- a34f1cb67d: Use Bech32 instead of Hex for private key export, supports both Hex and Bech32 for
  importing

### Patch Changes

- a34f1cb67d: deprecate ExportedKeypair
- c08e3569ef: Export all keypair utilities
- 9a14e61db4: Allow signer in signAndExecuteTransactionBlock to be a Signer rather than a Keypair
- 13e922d9b1: Fix multiple shared objects not respecting mutable correctly
- 220a766d86: Fix WebSocket constructor not being properly assigned in SuiClient HTTP transport
- Updated dependencies [bae8802fe3]
  - @mysten/bcs@0.11.0

## 0.49.1

### Patch Changes

- 9ac0a4ec01: Add extensions to all sdk import paths
- Updated dependencies [9ac0a4ec01]
  - @mysten/bcs@0.10.1

## 0.49.0

### Minor Changes

- e5f9e3ba21: Replace tsup based build to fix issues with esm/cjs dual publishing

### Patch Changes

- Updated dependencies [e5f9e3ba21]
  - @mysten/bcs@0.10.0

## 0.48.1

### Patch Changes

- dd362ec1d6: Update docs url to sdk.mystenlabs.com
- Updated dependencies [dd362ec1d6]
  - @mysten/bcs@0.9.1

## 0.48.0

### Minor Changes

- cdcfa76c43: Add a new client method for retrieving epoch metrics (suix_getEpochMetrics)

### Patch Changes

- Updated dependencies [fce0a08d0f]
  - @mysten/bcs@0.9.0

## 0.47.0

### Minor Changes

- 0259aec82: Removed dependency on @open-rpc/client-js and replaced it with standard fetch and
  WebSocket based APIs

  If you are using the `subscribeEvent` or `subscribeTransaction` in environments that do not
  support the `WebSocket` api natively (This will be true for most versions of Node.js) you will
  need to provide a WebSocket implementation when creating your SuiClient. You can either use a
  global polyfill for the WebSocket class, or pass a compatible WebSocket implementation into
  SuiHTTPTransport (eg, using the `ws` package)

  ```typescript
  import { getFullnodeUrl, SuiClient, SuiHTTPTransport } from '@mysten/sui.js/client';
  import { WebSocket } from 'ws';

  new SuiClient({
  	transport: new SuiHTTPTransport({
  		url: getFullnodeUrl('mainnet'),
  		// The typescript definitions may not match perfectly, casting to never avoids these minor incompatibilities
  		WebSocketConstructor: WebSocket as never,
  	}),
  });
  ```

- 64d45ba27: Add support for zklogin sig inside multisig

### Patch Changes

- 194c980cb: Properly determine shared object mutability when being passed by value.
- 9ac7e2f3d: Add additional type exports to zklogin package

## 0.46.1

### Patch Changes

- 652bcdd92: Remove some multisig methods that had previously been deprecated and are no longer
  exported

## 0.46.0

### Minor Changes

- 093554a0d: Remove deprecated framework code.

### Patch Changes

- 28c2c3330: Use the same issuer string in address derivation for the two google's iss values
- 43444c58f: Extend the `TransactionBlock#object()` API to accept the `TransactionResult` type as
  well, so that it can be used flexibly in SDKs.
- 8d1e74e52: Fix setting gasPrice for devInspectTransactionBlock
- 3718a230b: Adds `txb.pure.id()` to pass ID pure values more intuitively

## 0.45.1

### Patch Changes

- 30b47b758: Fix formatting when parsing addresses with bcs.Address

## 0.45.0

### Minor Changes

- b9afb5567: adds "transfer to object" (receivingRef) support

## 0.44.0

### Minor Changes

- 11cf4e68b: Remove deprecated methods.

### Patch Changes

- b48289346: Mark packages as being side-effect free.
- Updated dependencies [b48289346]
  - @mysten/bcs@0.8.1

## 0.43.3

### Patch Changes

- 004fb1991: Export TransactionResult type

## 0.43.2

### Patch Changes

- 9b052166d: Register Option enum to sdk bcs registry

## 0.43.1

### Patch Changes

- faa13ded9: Ensure that TransactionBlocks can be copied via structuredClone to workaround bug in
  sui wallet
- c5684bb52: rename zk to zkLogin

## 0.43.0

### Minor Changes

- 781d073d9: Update getFaucetRequestStatus to GET request
- e4484852b: Improve APIs for building transaction inputs
  - txb.splitCoins now accepts `amounts`` as raw JavaScript number
  - txb.transferObjects now accepts `address` as JavaScript string
  - All single objects, or lists of objects, now also accepts object IDs as JavaScript strings
  - txb.pure accepts `SerializedBcs` (eg `txb.pure(bcs.U64.serialize(123))`)
  - Added pure helpers (`txb.pure.address()`, `txb.bool()`, and `txb.pure.u{8-256}()`) to simplify
    serialization of pure values
  - Deprecated using `txb.pure` with raw JavaScript values, or an explicit type argument.

- 1bc430161: Updated BCS defintions to use new BCS schema builder

### Patch Changes

- 3764c464f: - add support for basic parsing of zkLogin signatures
  - new zklogin package
- 71e0a3197: zklogin improvements
  - use new bcs api
  - rename `toBufferBE` to `toBigEndianBytes`
  - stop exporting `ZkLoginSignatureInputs` and `extractClaimValue`

- Updated dependencies [1bc430161]
- Updated dependencies [e4484852b]
  - @mysten/bcs@0.8.0

## 0.42.0

### Minor Changes

- fd8589806: Remove all previously deprecated exports from @mysten/sui.js

## 0.41.2

### Patch Changes

- Updated dependencies [290c8e640]
  - @mysten/bcs@0.7.4

## 0.41.1

### Patch Changes

- 24c21e1f0: Fix defaults not being applied correctly in websocket client

## 0.41.0

### Minor Changes

- ba8e3b857: Rename TransactionBlock generated type in @mysten/sui.js/client to SuiTransactionBlock
  to avoid conflicting names in exports

### Patch Changes

- f4b7b3474: Adds zk signature scheme

## 0.40.0

### Minor Changes

- a503cad34: Add exports to `@mysten/sui.js/client` for rpc method params

### Patch Changes

- 8281e3d25: Add new `sign` method to the TransactionBlock class, so that implementing transaction
  signing is easier.

## 0.39.0

### Minor Changes

- 47ea5ec7c: Update keypair signature methods to return bytes as a base64 encoded string for better
  compatability

## 0.38.0

### Minor Changes

- 67e581a5a: Added FromOrToAddress Transaction Filter
- cce6ffbcc: Add toSuiPublicKey method for retrieving the Sui representation of a raw public key
- 0f06d593a: Added a MultiSigPublicKey class for verifying multisig signatures
- 09f4ed3fc: update signMessage to correctly wrap PersonalMessages before signing
- 6d41059c7: Deprecate imports from the root path which can be imported from a modular export
- cc6441f46: The Sui TS SDK has been broken up into a set of modular exports, and all exports from
  the root of the package have been deprecated. The following export paths have been added:
  - `@mysten/sui.js/client` - A client for interacting with Sui RPC nodes.
  - `@mysten/sui.js/bcs` - A BCS builder with pre-defined types for Sui.
  - `@mysten/sui.js/transaction` - Utilities for building and interacting with transactions.
  - `@mysten/sui.js/keypairs/*` - Modular exports for specific KeyPair implementations.
  - `@mysten/sui.js/verify` - Methods for verifying transactions and messages.
  - `@mysten/sui.js/cryptography` - Shared types and classes for cryptography.
  - `@mysten/sui.js/multisig` - Utilities for working with multisig signatures.
  - `@mysten/sui.js/utils` - Utilities for formatting and parsing various Sui types.
  - `@mysten/sui.js/faucet`- Methods for requesting sui from a faucet.

  As part of this refactor we are deprecating a number of existing APIs:
  - `JsonRPCProvider` - This Provider pattern is being replaced by a new `SuiClient`
  - `SignerWithProver` and `RawSigner` - The Concept of Signers is being removed from the SDK.
    Signing in verifying has been moved to the KeyPair classes, and the
    `signAndExecuteTransactionBlock` method has been moved to the new `SuiClient`.
  - The `superstruct` type definitions for types used by JsonRPCProvider are being replaced with
    generated types exported from `@mysten/sui.js/client`. The new type definitions are pure
    typescript types and can't be used for runtime validation. By generating these as types, it will
    be easier to keep them in sync with the RPC definitions and avoid discrepancies between the type
    definitions in the SDK and the data returned by RPC methods.
  - A large number of "getters" are being deprecated. These getters were intended to reduce friction
    caused by rapid iteration in the RPC layer leading up to the mainnet launch. Now that mainnet
    has been launched the RPC API should be more stable, and many of these helpers can be replaced
    by simply accessing the nested properties in the returned data directly.

  The current release should be mostly backwards compatible, and all existing exports will continue
  to be available in this release (with deprecation warnings). With the large number of deprecations
  there may be functionality that should be moved into the new modular version of the SDK. If you
  find there are features that were deprecated without a suitable replacement, we have created a
  [Github Discussion thread](https://github.com/MystenLabs/sui/discussions/13150) to track those
  use-cases.

  #### Migrating imports

  To migrate imports, you should be able to hover over the deprecated import in the editor of you
  choice, this should provide either the deprecation message letting you know where to import the
  replacement from, or a like "The declaration was marked as deprecated here." with a link to the
  deprecation comment which will tell you how to update your import

  #### Migrating JsonRpcProvider

  The new SuiClient should mostly work as a drop in replacement for the `JsonRpcProvider` provider.
  Setting up a `SuiClient` is slightly different, but once constructed should work just like a
  provider.

  ```diff
  - import { JsonRpcProvider, devnetConnection } from '@mysten/sui.js';
  + import { SuiClient, getFullnodeUrl } from '@mysten/sui.js/client';

  - const provider = new JsonRpcProvider(localnetConnection);
  + const client = new SuiClient({ url: getFullnodeUrl('localnet')});
  ```

  #### Signing TransactionBlocks

  Signing and sending transaction blocks has change slightly with the deprecation of the `Signer`
  pattern:

  ```diff
  - import {
  -    Ed25519Keypair,
  -    JsonRpcProvider,
  -    RawSigner,
  -    TransactionBlock,
  -    localnetConnection,
  - } from '@mysten/sui.js';
  + import { Ed25519Keypair } from '@mysten/sui.js/keypairs/ed25519';
  + import { SuiClient, getFullnodeUrl } from '@mysten/sui.js/client';
  + import { TransactionBlock } from '@mysten/sui.js/transactions';

    const keypair = new Ed25519Keypair()
  - const provider = new JsonRpcProvider(localnetConnection);
  - const signer = new RawSigner(keyPair, provider);
  + const client = new SuiClient({ url: getFullnodeUrl('localnet')});

  - const result = await signer.signAndExecuteTransactionBlock({
  + const result = await client.signAndExecuteTransactionBlock({
  +   signer: keypair,
      transactionBlock: tx,
      options: { ... }
    })
  ```

  #### Migrating faucet requests

  The ability to request Sui from a faucet was not added to `SuiClient`, instead you will need to
  use a method `@mysten/sui.js/faucet` to make these requests

  ```diff
  - import { JsonRpcProvider, devnetConnection } from '@mysten/sui.js';
  - const provider = new JsonRpcProvider(devnetConnection);
  + import { requestSuiFromFaucetV0, getFaucetHost } from '@mysten/sui.js/faucet';

  - await provider.requestSuiFromFaucet(
  -  '<YOUR SUI ADDRESS>'
  - );
  + await requestSuiFromFaucetV0({
  +   host: getFaucetHost('devnet'),
  +   recipient: '<YOUR SUI ADDRESS>',
  +});
  ```

- 001148443: Introduce new `@mysten/sui.js/faucet` export, which should be used for all faucet
  interactions. This deprecates the previous `requestSuiFromFaucet` APIs that existed on the
  `JsonRpcProvider` and `Signer` classes.

### Patch Changes

- ad46f9f2f: add getAllEpochAddressMetrics method to rpc-provider
- 34242be56: Add new `isTransactionBlock` method, and deprecate the previous `TransactionBlock.is`
  method
- 4e2a150a1: websocket client memory leak fix in reconnect logics
- 83d0fb734: Deprecate type aliases for strings.

## 0.37.1

### Patch Changes

- 34cc7d610: Fix unhandled rejections thrown by waitForTransaction

## 0.37.0

### Minor Changes

- 93794f9f2: Update build to avoid bundling for better modularity
- a17d3678a: Add keypair exports to allow modular imports for various keypair types

### Patch Changes

- 36f2edff3: Use splitGenericParamaters util from bcs
- 75d1a190d: Fix bug that prevented deserializing transaction blocks with a set expiration
- c3a4ec57c: Add explicit dependency on events package
- 2f37537d5: Update `SuiEventFilter` structure for `TimeRange` query.
- 00484bcc3: add method to create Ed25519Keypair from a mnemonic seed
- Updated dependencies [36f2edff3]
  - @mysten/bcs@0.7.3

## 0.36.0

### Minor Changes

- 3ea9adb71a: Add multisig support
- 1cfb1c9da3: The `TransactionBlock` builder now uses the protocol config from the chain when
  constructing and validating transactions, instead of using hard-coded limits. If you wish to
  perform signing offline (without a provider), you can either define a `protocolConfig` option when
  building a transaction, or explicitly set `limits`, which will be used instead of the protocol
  config.
- fb3bb9118a: Remove logging of RPCValidation errors when typescript types do not match RPC response
  types

### Patch Changes

- 1cfb1c9da3: Added `getProtocolConfig()` method to the provider.
- Updated dependencies [ca5c72815d]
- Updated dependencies [fdb569464e]
  - @mysten/bcs@0.7.2

## 0.35.1

### Patch Changes

- 09d77325a9: Add new SuiNS Toolkit package.

## 0.35.0

### Minor Changes

- 470c27af50: Added network address metrics
- 671faefe3c: Add `getChainIdentifier` method
- 9ce7e051b4: Update internal client to use `@open-rpc/client-js` instead of `jayson` and
  `rpc-websockets`. This results in a more consistent experience and better error messaging.

### Patch Changes

- 4ea96d909a: the event BCS data is a base64 string
- bcbb178c44: Fixes BCS definition so it matches the RPC one
- 03828224c9: Previously, effects had an unwrapped_then_deleted field on ts-sdk. This is an issue
  since jsonrpc returns the field as unwrappedThenDeleted. Update the transaction type definition to
  use camelcase.
- 9ce7e051b4: Add `subscribeTransaction` method.
- bb50698551: Fixes BCS type definition in the type layout

## 0.34.1

### Patch Changes

- 85719ac933: Add `tryGetPastObject` support in the provider.
- c3d9cc87f3: Update ts-sdk e2e test to reflect new rpc error language
- 02a6063f82: Add `normalizeStructTag` and `parseStructTag` helper functions

## 0.34.0

### Minor Changes

- 280821e0ab: Add "mainnet" connection to the list of available connections

### Patch Changes

- 6a9abe9e38: Fix `type` field in MakeMoveVec

## 0.33.0

### Minor Changes

- 7915de531: Strip disassembled modules from publish/upgrade transaction inputs.
- e61ed2bac: Added new TransactionFilter fields

### Patch Changes

- 6f9fc94ca: Increase max size of pure inputs
- 605eac8c6: Bugfix for makeMoveVec when not providing type arguments.
- 262e3dfdd: Add support for account switching in Wallet Kit.
- 91c63e4f8: Fix transaction building with >50 input objects.
- 5053a8dc8: Add getValidatorsApy to rpc

## 0.32.2

### Patch Changes

- 4ae3cbea3: Response for `getCoinMetadata` is now nullable, in the event that no metadata can be
  found.
- d2755a496: Fix dependency on msw
- f612dac98: Change the default gas budgeting to take storage rebates into account.
- c219e7470: Changed the response type of `getRpcApiVersion` to string.
- 59ae0e7d6: Removed `skipDataValidation` option, this is now not configurable and is the default
  behavior.
- c219e7470: Fix type of `limit` on `getCheckpoints` and `getEpochs` API so that is correctly a
  number.
- 4e463c691: Add `waitForTransactionBlock` API to wait for a transaction to be available over the
  API.
- b4f0bfc76: Fix type definitions for package exports.
- Updated dependencies [b4f0bfc76]
  - @mysten/bcs@0.7.1

## 0.32.1

### Patch Changes

- 3224ffcd0: Adding support for the `upgrade` transaction type.

## 0.32.0

### Minor Changes

- 9b42d0ada: This release replaces all uint64 and uint128 numbers with BigInt in all JSON RPC
  responses to preserve precision. This is a Major Breaking Change - you must update your TS-SDK to
  latest version

## 0.31.0

### Minor Changes

- 976d3e1fe: Add new `getNetworkMetrics` endpoint to JSONRPCProvider.
- 5a4e3e416: Change getOwnedObject to ignore checkpoint and return latest objects

### Patch Changes

- 0419b7c53: Match ts Publish schema to rust sdk
- f3c096e3a: Fix PaginatedObjectsResponse schema
- 27dec39eb: Make getOwnedObjects backward compatible from 0.29 to 0.30.

## 0.30.0

### Minor Changes

- 956ec28eb: Change `signMessage` to return message bytes. Add support for sui:signMessage in the
  wallet standard
- 4adfbff73: Use Blake2b instead of sha3_256 for address generation
- 4c4573ebe: Removed DevInspectResultsType and now DevInspectResults has a property results of
  ExecutionResultType and a property error
- acc2edb31: Update schema for `SuiSystemState` and `DelegatedStake`
- 941b03af1: Change functions in transactions.ts of ts-sdk such that: `getTotalGasUsed` and
  `getTotalGasUsedUpperBound` of ts-sdk return a `bigint`,fields of `gasCostSummary` are defined as
  `string`, `epochId` is defined as `string`. In `sui-json-rpc` the corresponding types are defined
  as `BigInt`. Introduce `SuiEpochId` type to `sui-json-rpc` types that is a `BigInt`.
- a6690ac7d: Changed the default behavior of `publish` to publish an upgreadeable-by-sender package
  instead of immutable.
- a211dc03a: Change object digest from Base64 encoded to Base58 encoded for rpc version >= 0.28.0
- 4c1e331b8: Gas budget is now optional, and will automatically be computed by executing a dry-run
  when not provided.
- 19b567f21: Unified self- and delegated staking flows. Removed fields from `Validator`
  (`stake_amount`, `pending_stake`, and `pending_withdraw`) and renamed `delegation_staking_pool` to
  `staking_pool`. Additionally removed the `validator_stake` and `delegated_stake` fields in the
  `ValidatorSet` type and replaced them with a `total_stake` field.
- 7659e2e91: Introduce new `Transaction` builder class, and deprecate all existing methods of
  sending transactions. The new builder class is designed to take full advantage of Programmable
  Transactions. Any transaction using the previous `SignableTransaction` interface will be converted
  to a `Transaction` class when possible, but this interface will be fully removed soon.
- 0d3cb44d9: Change all snake_case field in ts-sdk normalized.ts to camelCase.
- 36c264ebb: Remove `generateTransactionDigest`. Use one of the following instead:
  `signer.getTransactionDigest`, `Transaction.getDigest()` or
  `TransactionDataBuilder.getDigestFromBytes()` instead.
- 891abf5ed: Remove support for RPC Batch Request in favor of multiGetTransactions and
  multiGetObjects
- 2e0ef59fa: Added VALIDATORS_EVENTS_QUERY
- 33cb357e1: Change functions in json-rpc-provider.ts of ts-sdk such that:
  `getTotalTransactionBlocks`, `getReferenceGasPrice` return a `bigint`,
  `getLatestCheckpointSequenceNumber` returns a `string`, `gasPrice` of `devInspectTransactionBlock`
  is defined as a `string`, checkpoint sequence number of `getCheckpoint` is defined as a `string`,
  `cursor` of `getCheckpoints` is defined as a `string`. Introduce `SuiCheckpointSequenceNumber`
  type in sui-json-rpc-types that is a `BigInt` to use instead of `CheckpointSequenceNumber` of
  sui-types.
- 6bd88570c: Rework all coin APIs to take objects as arguments instead of positional arguments.
- f1e42f792: Consolidate get_object and get_raw_object into a single get_object endpoint which now
  takes an additional config parameter with type `SuiObjectDataOptions` and has a new return type
  `SuiObjectResponse`. By default, only object_id, version, and digest are fetched.
- 272389c20: Support for new versioned TransactionData format
- 3de8de361: Remove `getSuiSystemState` method. Use `getLatestSuiSystemState` method instead.
- be3c4f51e: Add `display` field in `SuiObjectResponse` for frontend rendering. See more details in
  https://forums.sui.io/t/nft-object-display-proposal/4872
- dbe73d5a4: Update `executeTransaction` and `signAndExecuteTransaction` to take in an additional
  parameter `SuiTransactionBlockResponseOptions` which is used to specify which fields to include in
  `SuiTransactionBlockResponse` (e.g., transaction, effects, events, etc). By default, only the
  transaction digest will be included.
- c82e4b454: Introduce BigInt struct to sui-json-rpc-types to serialize and deserialize amounts
  to/from string. Change ts-sdk to serialize amounts of PaySui and Pay as string.
- 7a2eaf4a3: Changing the SuiObjectResponse struct to use data/error fields instead of
  details/status
- 2ef2bb59e: Deprecate getTransactionDigestsInRange. This method will be removed before April 2023,
  please use `getTransactions` instead
- 9b29bef37: Pass blake2b hash to signer API
- 8700809b5: Add a new `getCheckpoints` endpoint that returns a paginated list of checkpoints.
- 5c3b00cde: Add object id to staking pool and pool id to staked sui.
- 01272ab7d: Remove deprecated `getCheckpointContents`, `getCheckpointContentsByDigest`,
  `getCheckpointSummary` and `getCheckpointSummaryByDigest` methods.
- 9822357d6: Add getStakesByIds to get DelegatedStake queried by id
- 3d9a04648: Adds `deactivation_epoch` to staking pool object, and adds `inactive_pools` to the
  validator set object.
- da72e73a9: Change the address of Move package for staking and validator related Move modules.
- a0955c479: Switch from 20 to 32-byte address. Match Secp256k1.deriveKeypair with Ed25519.
- 0c9047698: Remove all gas selection APIs from the json rpc provider.
- d5ef1b6e5: Added dependencies to publish command, dependencies now also returned from the sui move
  CLI with the `--dump-bytecode-as-base64` flag
- 0a7b42a6d: This changes almost all occurences of "delegate", "delegation" (and various
  capitalizations/forms) to their equivalent "stake"-based name. Function names, function argument
  names, RPC endpoints, Move functions, and object fields have been updated with this new naming
  convention.
- 3de8de361: Remove `getValidators` API. Use `getLatestSuiSystemState` instead.
- dd348cf03: Refactor `getTransactions` to `queryTransactions`
- 57c17e02a: Removed `JsonRpcProviderWithCache`, use `JsonRpcProvider` instead.
- 65f1372dd: Rename `provider.getTransactionWithEffects` to `provider.getTransaction`. The new
  method takes in an additional parameter `SuiTransactionBlockResponseOptions` to configure which
  fields to fetch(transaction, effects, events, etc). By default, only the transaction digest will
  be returned.
- a09239308: [testing only] an intent scope can be passed in to verifyMessage
- fe335e6ba: Removed usage of `cross-fetch` in the TypeScript SDK. If you are running in an
  environment that does not have `fetch` defined, you will need to polyfill it.
- 5dc25faad: Remove getTransactionDigestsInRange from the SDK
- 64234baaf: added combined `getCheckpoint` endpoint for retrieving information about a checkpoint
- d3170ba41: All JSON-RPC APIs now accept objects instead of positional arugments.
- a6ffb8088: Removed events from transaction effects, TransactionEvents will now be provided in the
  TransactionResponse, along side TransactionEffects.
- 3304eb83b: Refactor Rust SuiTransactionBlockKind to be internally tagged for Json serialization
  with tag="type" and SuiEvent to be adjacently tagged with tag="type" and content="content"
- 4189171ef: Adds support for validator candidate.
- 77bdf907f: When parsing u64, u128, and u256 values with bcs, they are now string encoded.
- a74df16ec: Minor change to the system transaction format
- 0f7aa6507: Switching the response type of the getOwnedObjects api to a paginatedObjects response,
  and also moving filtering to FN
- 9b60bf700: Change all snake_case fields in checkpoint.ts and faucet.ts to camelCase
- 64fb649eb: Remove old `SuiExecuteTransactionResponse` interface, and `CertifiedTransaction`
  interface in favor of the new unified `SuiTransactionBlockResponse` interfaces.
- a6b0c4e5f: Changed the getOwnerObjectsForAddress api to getOwnedObjects, and added options/
  pagination to the parameters

### Patch Changes

- 00bb9bb66: Correct "consensus_address" in ValidatorMetadata to "primary_address"
- 14ba89144: Change StakingPool structure by removing pool token supply and adding exchange rates.
- 3eb3a1de8: Make Ed25519 ExportedKeyPair only use 32 bytes seed.
- 4593333bd: Add optional parameter for filtering object by type in getOwnedObjectsByAddress
- 79c2165cb: Remove locked coin staking
- 210840114: Add cross-env to prepare:e2e script for Windows machines functionality
- Updated dependencies [19b567f21]
- Updated dependencies [5c3b00cde]
- Updated dependencies [3d9a04648]
- Updated dependencies [a8049d159]
- Updated dependencies [a0955c479]
- Updated dependencies [0a7b42a6d]
- Updated dependencies [77bdf907f]
  - @mysten/bcs@0.7.0

## 0.29.1

### Patch Changes

- 31bfcae6a: Make arguments field optional for MoveCall to match Rust definition. This fixes a bug
  where the Explorer page does not load for transactions with no argument.

## 0.29.0

### Minor Changes

- f2e713bd0: Add TransactionExpiration to TransactionData
- 4baf554f1: Make fromSecretKey take the 32 bytes privkey
- aa650aa3b: Introduce new `Connection` class, which is used to define the endpoints that are used
  when interacting with the network.
- 6ff0c785f: Use DynamicFieldName struct instead of string for dynamic field's name

### Patch Changes

- f1e3a0373: Expose rpcClient and websocketClient options
- 0e202a543: Remove pending delegation switches.
- 67e503c7c: Move base58 libraries to BCS
- Updated dependencies [0e202a543]
  - @mysten/bcs@0.6.1

## 0.28.0

### Minor Changes

- a67cc044b: Transaction signatures are now serialized into a single string, and all APIs that
  previously took the public key, signature, and scheme now just take the single serialized
  signature string. To help make parsing this easier, there are new `toSerializedSignature` and
  `toParsedSignaturePubkeyPair` methods exposed as well.
- a67cc044b: The RawSigner now provides a `signTransaction` function, which can be used to sign a
  transaction without submitting it to the network.
- a67cc044b: The RawSigner now provides a `signMessage` function that can be used to sign personal
  messages. The SDK also now exports a `verifyMessage` function that can be used to easily verify a
  message signed with `signMessage`.

### Patch Changes

- 24bdb66c6: Include client type and version in RPC client request headers
- Updated dependencies [598f106ef]
  - @mysten/bcs@0.6.0

## 0.27.0

### Minor Changes

- 473005d8f: Add protocol_version to CheckpointSummary and SuiSystemObject. Consolidate end-of-epoch
  information in CheckpointSummary.
- 59641dc29: Support for deserializing new ConsensusCommitPrologue system transaction
- 629804d26: Remove usage of `Base64DataBuffer`, and use `Uint8Array` instead.
- f51c85e85: remove get_objects_owned_by_object and replace it with get_dynamic_fields

### Patch Changes

- fcba70206: Add basic formatting utilities
- ebe6c3945: Support deserializing `paySui` and `payAllSui` transactions
- e630f6832: Added string option to getCheckpointContents call in SDK to support 0.22.0

## 0.26.1

### Patch Changes

- 97c46ca9d: Support calling Move function with "option" parameter

## 0.26.0

### Minor Changes

- a8746d4e9: update SuiExecuteTransactionResponse
- e6a71882f: Rename getDelegatedStake to getDelegatedStakes
- 21781ba52: Secp256k1 signs 64-bytes signature [r, s] instead of [r, s, v] with recovery id

### Patch Changes

- 034158656: Allow passing Pure args directly in Move call
- 57fc4dedd: Fix gas selection logic to take gas price into account
- e6a71882f: Add convenience methods in RpcTxnDataSerializer for building staking transactions
- b3ba6dfbc: Support Genesis transaction kind

## 0.25.0

### Minor Changes

- 7b4bf43bc: Support for interacting with Devnet v0.24+ where Move Calls refer to their packages by
  ObjectID only (not ObjectRef).

### Patch Changes

- ebfdd5c56: Adding Checkpoint APIs for ts sdk
- 72481e759: Updated to new dev inspect transaction layout
- 969a88669: RPC requests errors now don't include the html response text (to keep message shorter)

## 0.24.0

### Minor Changes

- 88a687834: Add methods for the CoinRead endpoints

### Patch Changes

- 01458ffd5: Fix websocket default port for DevNet
- a274ecfc7: Make previousTransaction optional for CoinStruct to support v0.22 network where it
  doesn't exist
- 89091ddab: change estimator logic to use upper bound
- 71bee7563: fix creating websocket url

## 0.23.0

### Minor Changes

- e26f47cbf: added getDelegatedStake and getValidators and validator type
- b745cde24: Add a call(endpoint, params) method to invoke any RPC endpoint
- 35e0df780: EventID should use TransactionDigest instead of TxSequence
- 5cd51dd38: Deprecate sui_executeTransaction in favor of sui_executeTransactionSerializedSig
- 8474242af: Add methods for getDynamicFields and getDynamicFieldObject
- f74181212: Add method to deserialize a public key, using it's schema and base64 data

### Patch Changes

- f3444bdf2: fix faucet response type
- 01efa8bc6: Add getReferenceGasPrice
- 01efa8bc6: Use reference gas price instead of a hardcoded "1" for transaction construction

## 0.22.0

### Minor Changes

- a55236e48: Add gas price field to RPC transaction data type

### Patch Changes

- 8ae226dae: Fix schema validation bug in Coin.newPayTransaction

## 0.21.0

### Minor Changes

- 4fb12ac6d: - removes `transfer` function from framework Coin
  - renames `newTransferTx` function from framework Coin to `newPayTransaction`. Also it's now a
    public method and without the need of signer so a dapp can use it
  - fixes edge cases with pay txs
- bb14ffdc5: Remove ImmediateReturn and WaitForTxCert from ExecuteTransactionRequestType
- d2015f815: Rebuilt type-narrowing utilties (e.g. `isSuiObject`) on top of Superstruct, which
  should make them more reliable. The type-narrowing functions are no longer exported, instead a
  Superstruct schema is exported, in addition to an `is` and `assert` function, both of which can be
  used to replace the previous narrowing functions. For example, `isSuiObject(data)` becomes
  `is(data, SuiObject)`.
- 7d0f25b61: Add devInspectTransaction, which is similar to dryRunTransaction, but lets you call any
  Move function(including non-entry function) with arbitrary values.

### Patch Changes

- 9fbe2714b: Add devInspectMoveCall, which is similar to devInspectTransaction, but lets you call
  any Move function without a gas object and budget

## 0.20.0

### Minor Changes

- ea71d8216: Use intent signing if sui version > 0.18

### Patch Changes

- f93b59f3a: Fixed usage of named export for CommonJS module

## 0.19.0

### Minor Changes

- 6c1f81228: Remove signature from trasaction digest hash
- 519e11551: Allow keypairs to be exported
- b03bfaec2: Add getTransactionAuthSigners endpoint

### Patch Changes

- b8257cecb: add missing int types
- f9be28a42: Fix bug in Coin.isCoin
- 24987df35: Regex change for account index for supporting multiple accounts

## 0.18.0

### Minor Changes

- 66021884e: Send serialized signature with new executeTransactionSerializedSig endpoint
- 7a67d61e2: Unify TxnSerializer interface
- 2a0b8e85d: Add base58 encoding for TransactionDigest

### Patch Changes

- 45293b6ff: Replace `getCoinDenominationInfo` with `getCoinMetadata`
- 7a67d61e2: Add method in SignerWithProvider for calculating transaction digest

## 0.17.1

### Patch Changes

- 623505886: Fix callArg serialization bug in LocalTxnSerializer

## 0.17.0

### Minor Changes

- a9602e533: Remove deprecated events API
- db22728c1: \* adds dryRunTransaction support
  - adds getGasCostEstimation to the signer-with-provider that estimates the gas cost for a
    transaction
- 3b510d0fc: adds coin transfer method to framework that uses pay and paySui

## 0.16.0

### Minor Changes

- 01989d3d5: Remove usage of Buffer within SDK
- 5e20e6569: Event query pagination and merge all getEvents\* methods

### Patch Changes

- Updated dependencies [1a0968636]
  - @mysten/bcs@0.5.0

## 0.15.0

### Minor Changes

- c27933292: Update the type of the `endpoint` field in JsonRpcProvider from string to object

### Patch Changes

- c27933292: Add util function for faucet
- 90898d366: Support passing utf8 and ascii string
- c27933292: Add constants for default API endpoints
- Updated dependencies [1591726e8]
- Updated dependencies [1591726e8]
  - @mysten/bcs@0.4.0

## 0.14.0

### Minor Changes

- 8b4bea5e2: Remove gateway related APIs
- e45b188a8: Introduce PaySui and PayAllSui native transaction types to TS SDK.

### Patch Changes

- e86f8bc5e: Add `getRpcApiVersion` to Provider interface
- b4a8ee9bf: Support passing a vector of objects in LocalTxnBuilder
- ef3571dc8: Fix gas selection bug for a vector of objects
- cccfe9315: Add deserialization util method to LocalTxnDataSerializer
- 2dc594ef7: Introduce getCoinDenominationInfo, which returns denomination info of a coin, now only
  supporting SUI coin.
- 4f0c611ff: Protocol change to add 'initial shared version' to shared object references.

## 0.13.0

### Minor Changes

- 1d036d459: Transactions query pagination and merge all getTransactions\* methods
- b11b69262: Add gas selection to LocalTxnSerializer
- b11b69262: Deprecate Gateway related APIs
- b11b69262: Add rpcAPIVersion to JsonRpcProvider to support multiple RPC API Versions

## 0.12.0

### Minor Changes

- e0b173b9e: Standardize Ed25519KeyPair key derivation with SLIP10
- 059ede517: Flip the default value of `skipDataValidation` to true in order to mitigate the impact
  of breaking changes on applications. When there's a mismatch between the TypeScript definitions
  and RPC response, the SDK now log a console warning instead of throwing an error.
- 03e6b552b: Add util function to get coin balances
- 4575c0a02: Fix type definition of SuiMoveNormalizedType
- ccf7f148d: Added generic signAndExecuteTransaction method to the SDK, which can be used with any
  supported type of transaction.

### Patch Changes

- e0b173b9e: Support Pay Transaction type in local transaction serializer

## 0.11.0

### Minor Changes

- d343b67e: Re-release packages

### Patch Changes

- Updated dependencies [d343b67e]
  - @mysten/bcs@0.3.0

## 0.11.0-pre

### Minor Changes

- 5de312c9: Add support for subscribing to events on RPC using "subscribeEvent".
- 5de312c9: Add support for Secp256k1 keypairs.

### Patch Changes

- c5e4851b: Updated build process from TSDX to tsup.
- a0fdb52e: Updated publish transactions to accept ArrayLike instead of Iterable.
- e2aa08e9: Fix missing built files for packages.
- Updated dependencies [c5e4851b]
- Updated dependencies [e2aa08e9]
  - @mysten/bcs@0.2.1
