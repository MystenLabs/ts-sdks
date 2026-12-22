# @mysten-incubation/sponsor

## 0.7.7

## 0.7.6

## 0.7.5

## 0.7.4

## 0.7.3

## 0.7.2

## 0.7.1

## 0.7.0

### Minor Changes

- 659c915: `noRestrictedMoveCalls` takes `{ restrictedMoveCalls? }`, a list of `package`,
  `package::module` or `package::module::function` entries, in place of `addressAliases` and
  `targets`, and throws if passed any other option:

  - `{ addressAliases: false }` → `{ restrictedMoveCalls: [] }`
  - `{ targets: { X: ... } }` → `{ restrictedMoveCalls: ['0x2::address_alias', X] }`
  - `'*'` with `except` → `allowedPackages` or `allowedFunctions`; other `except` lists → restrict
    the specific modules or functions instead

- faf8d74: `validSender()` no longer reads the gas owner's address alias set; it rejects an unset
  sender and a sender equal to the gas owner.
- f43f64d: Require `@mysten/sui@^3` as a peer dependency.

### Patch Changes

- faf8d74: `userSignatureMatchesSender` accepts signatures from the sender's address aliases,
  verified by the client's node.
- Updated dependencies [f43f64d]
- Updated dependencies [e39d2a9]
- Updated dependencies [659c915]
  - @mysten/wallet-sdk@0.12.0

## 0.6.1

### Patch Changes

- Updated dependencies [2c647e9]
  - @mysten/wallet-sdk@0.11.0

## 0.6.0

### Minor Changes

- 7a6b363: `createSponsor`'s `signer` can be a `RemoteSigner` (`toSuiAddress` and
  `signAndExecuteTransaction`), for sponsors whose key lives in another service. Validators still
  run first, and `signAndExecuteTransaction` returns the same results. A sponsor with a remote
  signer can't sign without executing, so its `signTransaction` throws.

## 0.5.1

## 0.5.0

### Minor Changes

- aa905dd: `validSender()` now also rejects a sender in the gas owner's on-chain address alias set
  (`SENDER_IS_SPONSOR`). It loads the alias object through `client`, and a failed load surfaces as
  `ANALYSIS_FAILED`.

## 0.4.0

### Minor Changes

- a70214d: **Behaviour change:** `defaults()` now includes `noRestrictedMoveCalls()`, so sponsors
  using the default validators reject calls into `0x2::address_alias` with `RESTRICTED_MOVE_CALL`,
  including sponsors that allowed them before. To keep sponsoring alias changes, leave it out of
  your validator list or pass `noRestrictedMoveCalls({ addressAliases: false })`. Pass `targets` to
  restrict more packages, modules or functions; invalid targets or levels throw when the validator
  is created.

### Patch Changes

- Updated dependencies [a70214d]
  - @mysten/wallet-sdk@0.10.0

## 0.3.12

## 0.3.11

## 0.3.10

## 0.3.9

## 0.3.8

## 0.3.7

## 0.3.6

## 0.3.5

## 0.3.4

## 0.3.3

## 0.3.2

## 0.3.1

## 0.3.0

### Minor Changes

- 15eb25e: Support sender allowance withdrawals while rejecting allowances funded by the gas
  sponsor. Expose `validationPolicy` to run the sponsor's validation engine without a local signer.

### Patch Changes

- Updated dependencies [15eb25e]
  - @mysten/wallet-sdk@0.9.0

## 0.2.20

## 0.2.19

## 0.2.18

### Patch Changes

- 5c16cf4: Add BCS, transaction schema, and gRPC support for `Validity` transaction expirations and
  allowed proposers. Also synchronize recently added transaction and execution error variants.

  The deprecated v1 JSON transaction format now represents `ValidDuring` and `Validity` expirations
  instead of collapsing them to `{ None: true }`. Previously a `Transaction.serialize()` ->
  `Transaction.from()` round trip silently discarded the expiration — and, for `Validity`, the set
  of validators allowed to propose the transaction — so the rebuilt transaction signed materially
  broader bytes. An expiration the v1 reader does not recognize is now an error rather than a silent
  downgrade.

## 0.2.17

## 0.2.16

## 0.2.15

## 0.2.14

## 0.2.13

## 0.2.12

## 0.2.11

## 0.2.10

## 0.2.9

### Patch Changes

- 8c4b149: Update dependencies to versions that resolve security advisories: hono,
  @hono/node-server, next, postcss, and valibot

## 0.2.8

## 0.2.7

## 0.2.6

## 0.2.5

## 0.2.4

## 0.2.3

## 0.2.2

## 0.2.1

### Patch Changes

- Updated dependencies [2f4d20f]
  - @mysten/wallet-sdk@0.8.0

## 0.2.0

### Minor Changes

- da3a7b2: Add transaction analyzer status metadata and optional dependency edges.

  Analyzer results now include `status`, and top-level analysis returns an overall status.
  Dependency objects can use `{ analyzer, required?, transform? }`; bare analyzer dependencies
  remain required and unwrap `result`, while `optional(analyzer)` and
  `{ analyzer, required: false }` pass the full dependency `AnalyzerResult` unless a custom
  transform is provided. The top-level analyzer key `status` is now reserved.

  Sponsor validation now preserves policy findings from validators that ran while separately
  reporting validators that failed or were skipped. Sponsor rejections include `policyIssues` and
  `analysisIssues`, and failed or skipped validators reject even when they surface no issue message.

  Auto-approval state mutation methods now require a `success` analysis result before mutating
  budgets or pending digests.

  Compatibility note: code that constructs analyzer results, constructs sponsor rejections, or
  exhaustively matches the old analyzer result union may need updates for the required `status`
  field, the `partial` and `skipped` statuses, and the required `policyIssues` and `analysisIssues`
  fields.

### Patch Changes

- Updated dependencies [da3a7b2]
  - @mysten/wallet-sdk@0.7.0

## 0.1.2

## 0.1.1

## 0.1.0

### Minor Changes

- 564c8e7: `Sponsor.signAndExecuteTransaction` now threads through every core `executeTransaction`
  prop (`signal`, etc.) and accepts a generic `include`, combined with the always-on `effects` so
  the result type reflects exactly what was requested. The dry-run that backs validation can
  likewise be extended: a validator declares the simulate `include` fields it needs (e.g.
  `include: { balanceChanges: true }`) and that requirement surfaces, typed, on `validationOptions`
  — `effects` stays forced on in both paths and can't be turned off.

### Patch Changes

- Updated dependencies [564c8e7]
  - @mysten/wallet-sdk@0.6.0

## 0.0.2

## 0.0.1

### Patch Changes

- Updated dependencies [cc5cb98]
- Updated dependencies [cc5cb98]
- Updated dependencies [cc5cb98]
  - @mysten/wallet-sdk@0.5.0
