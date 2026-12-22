# @mysten/enoki

## 2.0.7

## 2.0.6

### Patch Changes

- Updated dependencies [8d888b1]
  - @mysten/wallet-standard@0.23.0

## 2.0.5

## 2.0.4

## 2.0.3

## 2.0.2

## 2.0.1

## 2.0.0

### Patch Changes

- Updated dependencies [233b207]
- Updated dependencies [98cb619]
- Updated dependencies [e39d2a9]
- Updated dependencies [d4e4406]
- Updated dependencies [693482d]
- Updated dependencies [233b207]
- Updated dependencies [1bf4878]
- Updated dependencies [1871849]
- Updated dependencies [19d3a1c]
- Updated dependencies [52660ab]
- Updated dependencies [f43f64d]
- Updated dependencies [f43f64d]
- Updated dependencies [659c915]
- Updated dependencies [2cb1611]
- Updated dependencies [faf8d74]
- Updated dependencies [f43f64d]
- Updated dependencies [e39d2a9]
  - @mysten/sui@3.0.0
  - @mysten/wallet-standard@0.22.0
  - @mysten/webcrypto-signer@0.3.0

## 1.5.0

### Minor Changes

- 7a6b363: - `EnokiClient.prepareSponsoredTransaction({ transaction, network })` sets Enoki's
  sponsor as gas owner with an empty gas payment. It works with a public API key, so a browser can
  prepare a transaction, have the wallet sign it, and send it to your backend.
  `EnokiClient.getSponsorAddress({ network })` returns the cached address. The `enoki()` extension's
  `prepareSponsoredTransaction` and `getSponsorAddress` now use these.
  - `client.enoki.getSponsorSigner()` returns a remote signer for the sponsor SDK's `createSponsor`,
    so a sponsor built with it uses Enoki. Transactions Enoki declines are returned as `Rejected`.

## 1.4.0

### Minor Changes

- 83ab0c5: Add Enoki sponsorship in one request:

  - `enoki()` client extension: `client.enoki.sponsorAndExecuteTransaction({ transaction, signer })`
    builds the transaction with Enoki as gas owner, signs it, and has Enoki sponsor and execute it.
    It also accepts already-built bytes with a `signature`.
    `client.enoki.prepareSponsoredTransaction({ transaction })` sets Enoki as gas owner without
    building, for signing with a wallet or running your own checks first, and
    `client.enoki.getSponsorAddress()` returns the sponsor address.
  - `EnokiClient.sponsorAndExecuteTransaction`, and `sponsorAddresses` on `getApp`'s response.
  - `EnokiClientError#requiresRebuild` and `isStaleTransactionError`, for errors where the
    transaction must be built and signed again before retrying.

## 1.3.4

## 1.3.3

## 1.3.2

## 1.3.1

## 1.3.0

### Minor Changes

- 7a9b3e5: Add `@mysten/enoki/client` to import the Enoki API client and its types without loading
  wallet helpers or local zkLogin cryptography.

## 1.2.31

## 1.2.30

## 1.2.29

## 1.2.28

## 1.2.27

## 1.2.26

## 1.2.25

## 1.2.24

## 1.2.23

## 1.2.22

## 1.2.21

## 1.2.20

## 1.2.19

## 1.2.18

## 1.2.17

## 1.2.16

### Patch Changes

- f2f7048: Upgrade workspace dependencies, remove the legacy dapp-kit package, and migrate the
  remaining consumers to the current gRPC-based dapp-kit. Remove the legacy API reference while
  retaining the migration guide and deprecation notice.

## 1.2.15

## 1.2.14

## 1.2.13

## 1.2.12

## 1.2.11

## 1.2.10

## 1.2.9

## 1.2.8

## 1.2.7

## 1.2.6

## 1.2.5

## 1.2.4

## 1.2.3

## 1.2.2

## 1.2.1

## 1.2.0

### Minor Changes

- 7452835: `EnokiKeypair` now extends the shared `ZkLoginSigner` from `@mysten/sui/zklogin`,
  removing duplicated signature-wrapping logic. `signTransaction` / `signPersonalMessage` /
  `getPublicKey` are unchanged. Two behaviors are corrected to match `ZkLoginSigner`:
  `getKeyScheme()` now returns `'ZkLogin'` (previously the ephemeral key's scheme), and `sign()` now
  throws instead of returning a bare ephemeral signature (which was never valid for the zkLogin
  address).

## 1.1.1

## 1.1.0

### Minor Changes

- bbf63cb: Updated dependencies

### Patch Changes

- Updated dependencies [bbf63cb]
  - @mysten/utils@0.4.0
  - @mysten/wallet-standard@0.21.0
  - @mysten/webcrypto-signer@0.2.0

## 1.0.8

### Patch Changes

- 225f928: Set the Enoki wallet sender before building sign-and-execute transactions.
- Updated dependencies [5900ad5]
  - @mysten/sui@2.16.3

## 1.0.7

### Patch Changes

- f7de3e5: Restore docs in published tarballs.
- Updated dependencies [f7de3e5]
  - @mysten/sui@2.16.2
  - @mysten/utils@0.3.3
  - @mysten/wallet-standard@0.20.3
  - @mysten/webcrypto-signer@0.1.2

## 1.0.6

### Patch Changes

- 9e067cf: Validate the new per-package release flow end-to-end across every public @mysten package.
  No functional changes — empty patch bump to force the orchestrator to dispatch every
  release-<pkg>.yml workflow with `dry_run=false` so each package publishes via OIDC trusted
  publishing.
- Updated dependencies [9e067cf]
  - @mysten/sui@2.16.1
  - @mysten/utils@0.3.2
  - @mysten/wallet-standard@0.20.2
  - @mysten/webcrypto-signer@0.1.1

## 1.0.5

### Patch Changes

- 75a32c1: Switched the WebCrypto signer import to `@mysten/webcrypto-signer` (instead of
  `@mysten/signers/webcrypto`). No public API change. Enoki no longer depends on the larger
  `@mysten/signers` package, dropping the GCP KMS and Ledger HW transitive dependencies.
- Updated dependencies [75a32c1]
  - @mysten/webcrypto-signer@0.1.0

## 1.0.4

### Patch Changes

- 3dde32f: Fix deadlock in enoki wallet connect by replacing `allTasks()` with direct hydration
  awaiting, and make zkLogin state hydration lazy but safely awaitable via `ensureHydrated()`.

## 1.0.3

### Patch Changes

- 99d1e00: Add default export condition
- Updated dependencies [99d1e00]
  - @mysten/wallet-standard@0.20.1
  - @mysten/signers@1.0.1
  - @mysten/utils@0.3.1
  - @mysten/sui@2.3.2

## 1.0.2

### Patch Changes

- 53ff5aa: Allow any Sui client to be passed when registering enoki wallet
- Updated dependencies [265ec25]
  - @mysten/sui@2.3.1
  - @mysten/wallet-standard@0.20.0

## 1.0.1

### Patch Changes

- Updated dependencies [339d1e0]
  - @mysten/utils@0.3.0
  - @mysten/sui@2.0.1
  - @mysten/wallet-standard@0.20.0

## 1.0.0

### Minor Changes

- e00788c: Update to use SuiJsonRpcClient instead of SuiClient

  Updated all type signatures, internal usages, examples, and documentation to use
  `SuiJsonRpcClient` from `@mysten/sui/jsonRpc` instead of the deprecated `SuiClient` from
  `@mysten/sui/client`.

### Patch Changes

- Updated dependencies [e00788c]
- Updated dependencies [e00788c]
- Updated dependencies [e00788c]
- Updated dependencies [e00788c]
- Updated dependencies [e00788c]
- Updated dependencies [e00788c]
- Updated dependencies [e00788c]
- Updated dependencies [e00788c]
- Updated dependencies [e00788c]
- Updated dependencies [e00788c]
- Updated dependencies [e00788c]
- Updated dependencies [e00788c]
- Updated dependencies [e00788c]
- Updated dependencies [e00788c]
- Updated dependencies [e00788c]
- Updated dependencies [e00788c]
- Updated dependencies [e00788c]
  - @mysten/signers@1.0.0
  - @mysten/sui@2.0.0
  - @mysten/wallet-standard@0.20.0

## 0.13.0

### Minor Changes

- 95c02d8: Add `additionalEpochs` as part of the configuration to generate zkLogin nonce

## 0.12.15

### Patch Changes

- 746b660: open window with `about:blank` instead of `undefined`

## 0.12.14

### Patch Changes

- Updated dependencies [29e8b92]
  - @mysten/sui@1.45.2
  - @mysten/signers@0.6.2
  - @mysten/wallet-standard@0.19.9

## 0.12.13

### Patch Changes

- Updated dependencies [e3811f1]
  - @mysten/sui@1.45.1
  - @mysten/signers@0.6.1
  - @mysten/wallet-standard@0.19.8

## 0.12.12

### Patch Changes

- Updated dependencies [434381d]
  - @mysten/signers@0.6.0

## 0.12.11

### Patch Changes

- Updated dependencies [88bdbac]
  - @mysten/sui@1.45.0
  - @mysten/signers@0.5.10
  - @mysten/wallet-standard@0.19.7

## 0.12.10

### Patch Changes

- Updated dependencies [44d9b4f]
  - @mysten/sui@1.44.0
  - @mysten/signers@0.5.9
  - @mysten/wallet-standard@0.19.6

## 0.12.9

### Patch Changes

- @mysten/sui@1.43.2
- @mysten/signers@0.5.8
- @mysten/wallet-standard@0.19.5

## 0.12.8

### Patch Changes

- @mysten/sui@1.43.1
- @mysten/signers@0.5.7
- @mysten/wallet-standard@0.19.4

## 0.12.7

### Patch Changes

- Updated dependencies [f3b19a7]
- Updated dependencies [bf9f85c]
  - @mysten/sui@1.43.0
  - @mysten/signers@0.5.6
  - @mysten/wallet-standard@0.19.3

## 0.12.6

### Patch Changes

- Updated dependencies [98c8a27]
  - @mysten/sui@1.42.0
  - @mysten/signers@0.5.5
  - @mysten/wallet-standard@0.19.2

## 0.12.5

### Patch Changes

- Updated dependencies [d554cd2]
- Updated dependencies [04fcfbc]
  - @mysten/sui@1.41.0
  - @mysten/signers@0.5.4
  - @mysten/wallet-standard@0.19.1

## 0.12.4

### Patch Changes

- Updated dependencies [f5fc0c0]
- Updated dependencies [f5fc0c0]
  - @mysten/wallet-standard@0.19.0
  - @mysten/sui@1.40.0
  - @mysten/signers@0.5.3

## 0.12.3

### Patch Changes

- Updated dependencies [a9f9035]
  - @mysten/sui@1.39.1
  - @mysten/signers@0.5.2
  - @mysten/wallet-standard@0.18.1

## 0.12.2

### Patch Changes

- Updated dependencies [566b9ae]
- Updated dependencies [ca92487]
- Updated dependencies [5ab3c0a]
  - @mysten/wallet-standard@0.18.0
  - @mysten/sui@1.39.0
  - @mysten/signers@0.5.1

## 0.12.1

### Patch Changes

- Updated dependencies [0faabdc]
  - @mysten/signers@0.5.0

## 0.12.0

### Minor Changes

- ea1ac70: Update dependencies and improve support for typescript 5.9

### Patch Changes

- 1fb857c: reuse existing proof when available
- Updated dependencies [3c1741f]
- Updated dependencies [ea1ac70]
  - @mysten/sui@1.38.0
  - @mysten/wallet-standard@0.17.0
  - @mysten/signers@0.4.0

## 0.11.10

### Patch Changes

- Updated dependencies [c689b98]
- Updated dependencies [c689b98]
- Updated dependencies [5b9ff1a]
  - @mysten/sui@1.37.6
  - @mysten/wallet-standard@0.16.14
  - @mysten/signers@0.3.9

## 0.11.9

### Patch Changes

- Updated dependencies [3980d04]
  - @mysten/sui@1.37.5
  - @mysten/signers@0.3.8
  - @mysten/wallet-standard@0.16.13

## 0.11.8

### Patch Changes

- Updated dependencies [6b03e57]
  - @mysten/sui@1.37.4
  - @mysten/signers@0.3.7
  - @mysten/wallet-standard@0.16.12

## 0.11.7

### Patch Changes

- Updated dependencies [8ff1471]
  - @mysten/sui@1.37.3
  - @mysten/signers@0.3.6
  - @mysten/wallet-standard@0.16.11

## 0.11.6

### Patch Changes

- Updated dependencies [660377c]
  - @mysten/sui@1.37.2
  - @mysten/signers@0.3.5
  - @mysten/wallet-standard@0.16.10

## 0.11.5

### Patch Changes

- @mysten/sui@1.37.1
- @mysten/signers@0.3.4
- @mysten/wallet-standard@0.16.9

## 0.11.4

### Patch Changes

- Updated dependencies [72168f0]
  - @mysten/sui@1.37.0
  - @mysten/signers@0.3.3
  - @mysten/wallet-standard@0.16.8

## 0.11.3

### Patch Changes

- Updated dependencies [44354ab]
  - @mysten/sui@1.36.2
  - @mysten/signers@0.3.2
  - @mysten/wallet-standard@0.16.7

## 0.11.2

### Patch Changes

- d016fa8: support playtron provider with pkce oauth flow

## 0.11.1

### Patch Changes

- Updated dependencies [c76ddc5]
  - @mysten/sui@1.36.1
  - @mysten/signers@0.3.1
  - @mysten/wallet-standard@0.16.6

## 0.11.0

### Minor Changes

- 5d0269c: Split the `enoki:getMetadata` feature into `enoki:getMetadata` and `enoki:getSession`.

  `getWalletMetadata` now only returns the authentication provider, while `getSession` returns the
  zkLogin session data.

## 0.10.0

### Minor Changes

- 7a25d35: Use IndexedDB for persisting zkLogin state and session data

### Patch Changes

- f8f9afc: adds ONE Championship auth provider

## 0.9.1

### Patch Changes

- 1c4a82d: update links in package.json
- Updated dependencies [1c4a82d]
- Updated dependencies [783bb9e]
- Updated dependencies [783bb9e]
- Updated dependencies [5cbbb21]
  - @mysten/signers@0.3.0
  - @mysten/sui@1.36.0
  - @mysten/wallet-standard@0.16.5

## 0.9.0

### Minor Changes

- eba589c: AuthProviderOptions extraParams can also be a function

### Patch Changes

- Updated dependencies [888afe6]
  - @mysten/sui@1.35.0
  - @mysten/signers@0.2.19
  - @mysten/wallet-standard@0.16.4

## 0.8.0

### Minor Changes

- 4990b4b: Add multi-network support and an initializer plugin for the Enoki wallet standard
  implementation

## 0.7.1

### Patch Changes

- 7a91b1e: fix error creating idb for multiple networks
- Updated dependencies [3fb7a83]
  - @mysten/sui@1.34.0
  - @mysten/signers@0.2.18
  - @mysten/wallet-standard@0.16.3

## 0.7.0

### Minor Changes

- 4117d38: Add methods for filtering and identifying Enoki wallets given `UiWallet` handles
- 5ef7cad: Return information about the active session from the new `EnokiGetMetadata` feature
- 81804c7: Revert small change that made `getWalletMetadata` throw an error instead of returning
  null

## 0.6.20

### Patch Changes

- Updated dependencies [a00522b]
  - @mysten/sui@1.33.0
  - @mysten/signers@0.2.17
  - @mysten/wallet-standard@0.16.2

## 0.6.19

### Patch Changes

- Updated dependencies [6b7deb8]
  - @mysten/sui@1.32.0
  - @mysten/signers@0.2.16
  - @mysten/wallet-standard@0.16.1

## 0.6.18

### Patch Changes

- Updated dependencies [1ff4e57]
- Updated dependencies [550e2e3]
- Updated dependencies [550e2e3]
  - @mysten/sui@1.31.0
  - @mysten/wallet-standard@0.16.0
  - @mysten/signers@0.2.15

## 0.6.17

### Patch Changes

- Updated dependencies [5bd6ca3]
  - @mysten/sui@1.30.5
  - @mysten/signers@0.2.14
  - @mysten/wallet-standard@0.15.6

## 0.6.16

### Patch Changes

- Updated dependencies [5dce590]
- Updated dependencies [4a5aef6]
  - @mysten/sui@1.30.4
  - @mysten/signers@0.2.13
  - @mysten/wallet-standard@0.15.5

## 0.6.15

### Patch Changes

- bb7c03a: Update dependencies
- Updated dependencies [4457f10]
- Updated dependencies [bb7c03a]
  - @mysten/sui@1.30.3
  - @mysten/wallet-standard@0.15.4
  - @mysten/signers@0.2.12

## 0.6.14

### Patch Changes

- Updated dependencies [b265f7e]
  - @mysten/sui@1.30.2
  - @mysten/signers@0.2.11
  - @mysten/wallet-standard@0.15.3

## 0.6.13

### Patch Changes

- Updated dependencies [ec519fc]
  - @mysten/sui@1.30.1
  - @mysten/signers@0.2.10
  - @mysten/wallet-standard@0.15.2

## 0.6.12

### Patch Changes

- Updated dependencies [2456052]
- Updated dependencies [5264038]
- Updated dependencies [2456052]
- Updated dependencies [2456052]
- Updated dependencies [2456052]
- Updated dependencies [2456052]
  - @mysten/sui@1.30.0
  - @mysten/signers@0.2.9
  - @mysten/wallet-standard@0.15.1

## 0.6.11

### Patch Changes

- Updated dependencies [afbbb80]
  - @mysten/wallet-standard@0.15.0

## 0.6.10

### Patch Changes

- @mysten/sui@1.29.1
- @mysten/signers@0.2.8
- @mysten/wallet-standard@0.14.9

## 0.6.9

### Patch Changes

- Updated dependencies [8356318]
  - @mysten/signers@0.2.7

## 0.6.8

### Patch Changes

- Updated dependencies [7d66a32]
- Updated dependencies [eb91fba]
- Updated dependencies [19a8045]
  - @mysten/sui@1.29.0
  - @mysten/signers@0.2.6
  - @mysten/wallet-standard@0.14.8

## 0.6.7

### Patch Changes

- Updated dependencies [9a94aea]
  - @mysten/sui@1.28.2
  - @mysten/signers@0.2.5
  - @mysten/wallet-standard@0.14.7

## 0.6.6

### Patch Changes

- Updated dependencies [3cd4e53]
  - @mysten/sui@1.28.1
  - @mysten/signers@0.2.4
  - @mysten/wallet-standard@0.14.6

## 0.6.5

### Patch Changes

- Updated dependencies [2705dc8]
  - @mysten/sui@1.28.0
  - @mysten/signers@0.2.3
  - @mysten/wallet-standard@0.14.5

## 0.6.4

### Patch Changes

- 20568cd: Fix the public key not being stored in IndexedDB for `EnokiFlow` and Enoki wallets
- Updated dependencies [5cea435]
  - @mysten/sui@1.27.1
  - @mysten/signers@0.2.2
  - @mysten/wallet-standard@0.14.4

## 0.6.3

### Patch Changes

- Updated dependencies [4d13ef8]
- Updated dependencies [4d13ef8]
  - @mysten/sui@1.27.0
  - @mysten/signers@0.2.1
  - @mysten/wallet-standard@0.14.3

## 0.6.2

### Patch Changes

- 7ba32a4: update dependencies
- 4d7f04c: Add new EnokiClient methods
- Updated dependencies [156ae13]
- Updated dependencies [7ba32a4]
  - @mysten/signers@0.2.0
  - @mysten/wallet-standard@0.14.2
  - @mysten/sui@1.26.1

## 0.6.1

### Patch Changes

- Updated dependencies [906dd14]
  - @mysten/sui@1.26.0
  - @mysten/signers@0.1.17
  - @mysten/wallet-standard@0.14.1

## 0.6.0

### Minor Changes

- 132e67d: Add `registerEnokiWallets` for better compatibility with the wallet-standard and dApp-kit
- 132e67d: Deprecate `EnokiFlow` and remove sponsorship and execution from the EnokiFlow class

### Patch Changes

- 132e67d: Clear the ephemeral keypair from IDB for the experimental web crypto signer
- Updated dependencies [68a9ecd]
- Updated dependencies [e8b5d04]
  - @mysten/wallet-standard@0.14.0
  - @mysten/sui@1.25.0
  - @mysten/signers@0.1.16

## 0.5.3

### Patch Changes

- 850369a: Add experimental support for WebCrypto signer
- Updated dependencies [850369a]
  - @mysten/signers@0.1.15

## 0.5.2

### Patch Changes

- e8c4cd8: fix enoki sdk build
- 402c126: expose zkLogin public key

## 0.5.1

### Patch Changes

- Updated dependencies [cf3d12d]
  - @mysten/sui@1.24.0

## 0.5.0

### Minor Changes

- 8baac61: remove jose dependency
- d3cff85: Update EnokiKeypair and EnokiPublicKey classes to use correct publicKey bytes

### Patch Changes

- Updated dependencies [8baac61]
- Updated dependencies [8baac61]
  - @mysten/sui@1.23.0

## 0.4.26

### Patch Changes

- Updated dependencies [03975f4]
  - @mysten/sui@1.22.0

## 0.4.25

### Patch Changes

- @mysten/sui@1.21.2

## 0.4.24

### Patch Changes

- @mysten/sui@1.21.1

## 0.4.23

### Patch Changes

- Updated dependencies [3d8a0d9]
- Updated dependencies [20a5aaa]
  - @mysten/sui@1.21.0

## 0.4.22

### Patch Changes

- Updated dependencies [827a200]
  - @mysten/sui@1.20.0

## 0.4.21

### Patch Changes

- Updated dependencies [c39f32f]
- Updated dependencies [539168a]
  - @mysten/sui@1.19.0

## 0.4.20

### Patch Changes

- 7abd243: Update repo links
- Updated dependencies [7abd243]
  - @mysten/sui@1.18.1

## 0.4.19

### Patch Changes

- Updated dependencies [4f012b9]
- Updated dependencies [85bd9e4]
- Updated dependencies [5e3709d]
- Updated dependencies [b2928a9]
- Updated dependencies [dc0e21e]
- Updated dependencies [85bd9e4]
- Updated dependencies [a872b97]
  - @mysten/sui@1.18.0

## 0.4.18

### Patch Changes

- Updated dependencies [20af12d]
  - @mysten/sui@1.17.0

## 0.4.17

### Patch Changes

- Updated dependencies [100207f]
  - @mysten/sui@1.16.2

## 0.4.16

### Patch Changes

- 69ee5cc: remove @mysten/zklogin dependency

## 0.4.15

### Patch Changes

- @mysten/sui@1.16.1
- @mysten/zklogin@0.8.1

## 0.4.14

### Patch Changes

- Updated dependencies [ec2dc7f]
- Updated dependencies [ec2dc7f]
  - @mysten/sui@1.16.0
  - @mysten/zklogin@0.8.0

## 0.4.13

### Patch Changes

- @mysten/sui@1.15.1
- @mysten/zklogin@0.7.30

## 0.4.12

### Patch Changes

- Updated dependencies [6460e45]
  - @mysten/sui@1.15.0
  - @mysten/zklogin@0.7.29

## 0.4.11

### Patch Changes

- Updated dependencies [938fb6e]
  - @mysten/sui@1.14.4
  - @mysten/zklogin@0.7.28

## 0.4.10

### Patch Changes

- Updated dependencies [d5a23d7]
  - @mysten/sui@1.14.3
  - @mysten/zklogin@0.7.27

## 0.4.9

### Patch Changes

- Updated dependencies [e7bc63e]
  - @mysten/sui@1.14.2
  - @mysten/zklogin@0.7.26

## 0.4.8

### Patch Changes

- Updated dependencies [69ef100]
  - @mysten/sui@1.14.1
  - @mysten/zklogin@0.7.25

## 0.4.7

### Patch Changes

- Updated dependencies [c24814b]
  - @mysten/sui@1.14.0
  - @mysten/zklogin@0.7.24

## 0.4.6

### Patch Changes

- Updated dependencies [477d2a4]
  - @mysten/sui@1.13.0
  - @mysten/zklogin@0.7.23

## 0.4.5

### Patch Changes

- Updated dependencies [5436a90]
- Updated dependencies [5436a90]
  - @mysten/sui@1.12.0
  - @mysten/zklogin@0.7.22

## 0.4.4

### Patch Changes

- Updated dependencies [489f421]
- Updated dependencies [489f421]
  - @mysten/sui@1.11.0
  - @mysten/zklogin@0.7.21

## 0.4.3

### Patch Changes

- Updated dependencies [830b8d8]
  - @mysten/sui@1.10.0
  - @mysten/zklogin@0.7.20

## 0.4.2

### Patch Changes

- Updated dependencies [2c96b06]
- Updated dependencies [1fd22cc]
  - @mysten/sui@1.9.0
  - @mysten/zklogin@0.7.19

## 0.4.1

### Patch Changes

- Updated dependencies [569511a]
  - @mysten/sui@1.8.0
  - @mysten/zklogin@0.7.18

## 0.4.0

### Minor Changes

- f589885: Add sdk methods for managing enoki subnames

## 0.3.17

### Patch Changes

- Updated dependencies [143cd9d]
- Updated dependencies [4357ac6]
- Updated dependencies [4019dd7]
- Updated dependencies [4019dd7]
- Updated dependencies [00a974d]
  - @mysten/sui@1.7.0
  - @mysten/zklogin@0.7.17

## 0.3.16

### Patch Changes

- Updated dependencies [a3e32fe]
  - @mysten/sui@1.6.0
  - @mysten/zklogin@0.7.16

## 0.3.15

### Patch Changes

- Updated dependencies [6f79ed9]
  - @mysten/zklogin@0.7.15

## 0.3.14

### Patch Changes

- Updated dependencies [0851b31]
- Updated dependencies [f37b3c2]
  - @mysten/sui@1.5.0
  - @mysten/zklogin@0.7.14

## 0.3.13

### Patch Changes

- Updated dependencies [4419234]
  - @mysten/sui@1.4.0
  - @mysten/zklogin@0.7.13

## 0.3.12

### Patch Changes

- Updated dependencies [a45f461]
  - @mysten/sui@1.3.1
  - @mysten/zklogin@0.7.12

## 0.3.11

### Patch Changes

- 0f27a97: Update dependencies
- Updated dependencies [7fc464a]
- Updated dependencies [086b2bc]
- Updated dependencies [0fb0628]
- Updated dependencies [cdedf69]
- Updated dependencies [0f27a97]
- Updated dependencies [beed646]
  - @mysten/sui@1.3.0
  - @mysten/zklogin@0.7.11

## 0.3.10

### Patch Changes

- Updated dependencies [06a900c1ab]
- Updated dependencies [45877014d1]
- Updated dependencies [87d6f75403]
  - @mysten/sui@1.2.1
  - @mysten/zklogin@0.7.10

## 0.3.9

### Patch Changes

- Updated dependencies [fef99d377f]
  - @mysten/sui@1.2.0
  - @mysten/zklogin@0.7.9

## 0.3.8

### Patch Changes

- Updated dependencies [0dfff33b95]
  - @mysten/sui@1.1.2
  - @mysten/zklogin@0.7.8

## 0.3.7

### Patch Changes

- Updated dependencies [101f1ff4b8]
  - @mysten/sui@1.1.1
  - @mysten/zklogin@0.7.7

## 0.3.6

### Patch Changes

- Updated dependencies [bae8f9683c]
  - @mysten/sui@1.1.0
  - @mysten/zklogin@0.7.6

## 0.3.5

### Patch Changes

- Updated dependencies [369b924343]
  - @mysten/sui@1.0.5
  - @mysten/zklogin@0.7.5

## 0.3.4

### Patch Changes

- Updated dependencies [f1e828f557]
  - @mysten/sui@1.0.4
  - @mysten/zklogin@0.7.4

## 0.3.3

### Patch Changes

- Updated dependencies [1f20580841]
  - @mysten/sui@1.0.3
  - @mysten/zklogin@0.7.3

## 0.3.2

### Patch Changes

- Updated dependencies [f0a839f874]
  - @mysten/sui@1.0.2
  - @mysten/zklogin@0.7.2

## 0.3.1

### Patch Changes

- Updated dependencies [6fc6235984]
  - @mysten/sui@1.0.1
  - @mysten/zklogin@0.7.1

## 0.3.0

### Minor Changes

- a92b03de42: The Typescript SDK has been renamed to `@mysten/sui` and includes many new features
  and breaking changes. See the
  [full migration guide](https://sdk.mystenlabs.com/sui/migrations/sui-1.0) for details on how to
  upgrade.

### Patch Changes

- Updated dependencies [ebdfe7cf21]
- Updated dependencies [a92b03de42]
  - @mysten/sui@1.0.0
  - @mysten/zklogin@0.7.0

## 0.2.8

### Patch Changes

- 7e88f74d66: Add support for signing personal messages

## 0.2.7

### Patch Changes

- Updated dependencies [99b112178c]
  - @mysten/sui.js@0.54.1
  - @mysten/zklogin@0.6.3

## 0.2.6

### Patch Changes

- Updated dependencies [b7f673dbd9]
- Updated dependencies [123b42c75c]
  - @mysten/sui.js@0.54.0
  - @mysten/zklogin@0.6.2

## 0.2.5

### Patch Changes

- Updated dependencies [774bfb41a8]
  - @mysten/sui.js@0.53.0
  - @mysten/zklogin@0.6.1

## 0.2.4

### Patch Changes

- Updated dependencies [e279098cff]
  - @mysten/zklogin@0.6.0

## 0.2.3

### Patch Changes

- 049610aeb6: Add network to execution flow
- 9a1406a396: Add missing network param to enokiflow
- Updated dependencies [929db4976a]
  - @mysten/sui.js@0.52.0
  - @mysten/zklogin@0.5.3

## 0.2.2

### Patch Changes

- Updated dependencies [b4ecdb5860]
  - @mysten/sui.js@0.51.2
  - @mysten/zklogin@0.5.2

## 0.2.1

### Patch Changes

- Updated dependencies [6984dd1e38]
  - @mysten/sui.js@0.51.1
  - @mysten/zklogin@0.5.1

## 0.2.0

### Minor Changes

- 3b1da3967a: Add support for secret key authentication

## 0.1.4

### Patch Changes

- f704211291: Add EnokiClientError to expose error details
- Updated dependencies [0cafa94027]
- Updated dependencies [3a84c3ab21]
  - @mysten/sui.js@0.51.0
  - @mysten/zklogin@0.5.0

## 0.1.3

### Patch Changes

- 4830361fa4: Updated typescript version
- Updated dependencies [4830361fa4]
  - @mysten/sui.js@0.50.1
  - @mysten/zklogin@0.4.3

## 0.1.2

### Patch Changes

- 33752daf9c: Fix decoding of ephemeral keypair secret
- 4bf3e0060b: Update to latest Enoki API changes
- Updated dependencies [a34f1cb67d]
- Updated dependencies [c08e3569ef]
- Updated dependencies [9a14e61db4]
- Updated dependencies [13e922d9b1]
- Updated dependencies [a34f1cb67d]
- Updated dependencies [220a766d86]
  - @mysten/sui.js@0.50.0
  - @mysten/zklogin@0.4.2

## 0.1.1

### Patch Changes

- Updated dependencies [9ac0a4ec01]
  - @mysten/sui.js@0.49.1
  - @mysten/zklogin@0.4.1

## 0.1.0

### Minor Changes

- e5f9e3ba21: Replace tsup based build to fix issues with esm/cjs dual publishing

### Patch Changes

- Updated dependencies [e5f9e3ba21]
  - @mysten/sui.js@0.49.0
  - @mysten/zklogin@0.4.0

## 0.0.8

### Patch Changes

- Updated dependencies [dd362ec1d6]
  - @mysten/sui.js@0.48.1
  - @mysten/zklogin@0.3.10

## 0.0.7

### Patch Changes

- dd485449a7: Update to new two-step API
- Updated dependencies [cdcfa76c43]
  - @mysten/sui.js@0.48.0
  - @mysten/zklogin@0.3.9

## 0.0.6

### Patch Changes

- 0eb6fa61b: Hydrate the session on mount

## 0.0.5

### Patch Changes

- Updated dependencies [0e3d0dfae]
  - @mysten/zklogin@0.3.8

## 0.0.4

### Patch Changes

- 732fdbb5b: Make enoki flow session observable. Expose state parameter on useAuthCallback.

## 0.0.3

### Patch Changes

- dfa523c77: Key storage off of the API key, and add APIs for transaction block sponsorship

## 0.0.2

### Patch Changes

- 180616bef: Rewrite the encryption layer
- 9ac7e2f3d: Introduce Enoki SDK
- Updated dependencies [194c980cb]
- Updated dependencies [9ac7e2f3d]
- Updated dependencies [0259aec82]
- Updated dependencies [64d45ba27]
  - @mysten/sui.js@0.47.0
  - @mysten/zklogin@0.3.7
