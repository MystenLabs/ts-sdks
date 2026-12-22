# @mysten/walletconnect-wallet

## 2.0.8

## 2.0.7

### Patch Changes

- Updated dependencies [8d888b1]
  - @mysten/wallet-standard@0.23.0

## 2.0.6

## 2.0.5

## 2.0.4

## 2.0.3

### Patch Changes

- bfcac42: Show the WalletConnect QR code above dApp modals such as dApp Kit's connect modal,
  instead of behind them.

## 2.0.2

### Patch Changes

- 343db01: Connect to wallets that don't implement `sui_getAccounts` (such as Binance Wallet) by
  reading the approved accounts from the WalletConnect session. Accounts found this way have no
  public key.

## 2.0.1

## 2.0.0

### Patch Changes

- 659c915: Serialize and build with `restrictedMoveCalls: []` for both `signTransaction` and
  `signAndExecuteTransaction`, since the bytes go to the remote wallet to approve, so the adapter
  doesn't refuse calls on the wallet's behalf.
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

## 1.3.0

### Minor Changes

- 5aa013b: Send transactions to WalletConnect wallets as base64-encoded BCS bytes, as required by
  the WalletConnect Sui RPC spec, instead of the SDK's JSON format. Wallets that only accepted the
  previous non-spec JSON payload will no longer be able to sign transactions from this package.

## 1.2.0

### Minor Changes

- 2ee43cf: Add an optional `dAppMetadata` option to `registerWalletConnectWallet` and
  `WalletConnectWallet` so dApps can pass their own name, description, URL and icons to
  WalletConnect

## 1.1.38

## 1.1.37

## 1.1.36

## 1.1.35

## 1.1.34

## 1.1.33

### Patch Changes

- f85f551: Wait for WalletConnect initialization, including retries, before connecting to prevent
  automatic reconnection from throwing. Silent reconnection without an existing Sui session now
  returns no accounts without starting a new connection, and empty account lookup results are
  handled safely.

## 1.1.32

## 1.1.31

## 1.1.30

## 1.1.29

## 1.1.28

## 1.1.27

## 1.1.26

## 1.1.25

## 1.1.24

## 1.1.23

## 1.1.22

## 1.1.21

## 1.1.20

## 1.1.19

## 1.1.18

### Patch Changes

- f2f7048: Upgrade workspace dependencies, remove the legacy dapp-kit package, and migrate the
  remaining consumers to the current gRPC-based dapp-kit. Remove the legacy API reference while
  retaining the migration guide and deprecation notice.

## 1.1.17

## 1.1.16

## 1.1.15

## 1.1.14

## 1.1.13

## 1.1.12

### Patch Changes

- 8c4b149: Update dependencies to versions that resolve security advisories: hono,
  @hono/node-server, next, postcss, and valibot

## 1.1.11

## 1.1.10

## 1.1.9

## 1.1.8

## 1.1.7

## 1.1.6

## 1.1.5

## 1.1.4

## 1.1.3

## 1.1.2

## 1.1.1

## 1.1.0

### Minor Changes

- bbf63cb: Updated dependencies

### Patch Changes

- Updated dependencies [bbf63cb]
  - @mysten/utils@0.4.0
  - @mysten/wallet-standard@0.21.0

## 1.0.4

### Patch Changes

- f7de3e5: Restore docs in published tarballs.
- Updated dependencies [f7de3e5]
  - @mysten/sui@2.16.2
  - @mysten/utils@0.3.3
  - @mysten/wallet-standard@0.20.3

## 1.0.3

### Patch Changes

- 9e067cf: Validate the new per-package release flow end-to-end across every public @mysten package.
  No functional changes — empty patch bump to force the orchestrator to dispatch every
  release-<pkg>.yml workflow with `dry_run=false` so each package publishes via OIDC trusted
  publishing.
- Updated dependencies [9e067cf]
  - @mysten/sui@2.16.1
  - @mysten/utils@0.3.2
  - @mysten/wallet-standard@0.20.2

## 1.0.2

### Patch Changes

- 99d1e00: Add default export condition
- Updated dependencies [99d1e00]
  - @mysten/wallet-standard@0.20.1
  - @mysten/utils@0.3.1
  - @mysten/sui@2.3.2

## 1.0.1

### Patch Changes

- Updated dependencies [339d1e0]
  - @mysten/utils@0.3.0
  - @mysten/sui@2.0.1
  - @mysten/wallet-standard@0.20.0

## 1.0.0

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
  - @mysten/sui@2.0.0
  - @mysten/wallet-standard@0.20.0

## 0.1.12

### Patch Changes

- Updated dependencies [29e8b92]
  - @mysten/sui@1.45.2
  - @mysten/wallet-standard@0.19.9

## 0.1.11

### Patch Changes

- e3811f1: update valibot
- Updated dependencies [e3811f1]
  - @mysten/sui@1.45.1
  - @mysten/wallet-standard@0.19.8

## 0.1.10

### Patch Changes

- Updated dependencies [88bdbac]
  - @mysten/sui@1.45.0
  - @mysten/wallet-standard@0.19.7

## 0.1.9

### Patch Changes

- Updated dependencies [44d9b4f]
  - @mysten/sui@1.44.0
  - @mysten/wallet-standard@0.19.6

## 0.1.8

### Patch Changes

- @mysten/sui@1.43.2
- @mysten/wallet-standard@0.19.5

## 0.1.7

### Patch Changes

- @mysten/sui@1.43.1
- @mysten/wallet-standard@0.19.4

## 0.1.6

### Patch Changes

- Updated dependencies [f3b19a7]
- Updated dependencies [bf9f85c]
  - @mysten/sui@1.43.0
  - @mysten/wallet-standard@0.19.3

## 0.1.5

### Patch Changes

- Updated dependencies [98c8a27]
  - @mysten/sui@1.42.0
  - @mysten/wallet-standard@0.19.2

## 0.1.4

### Patch Changes

- Updated dependencies [d554cd2]
- Updated dependencies [04fcfbc]
  - @mysten/sui@1.41.0
  - @mysten/wallet-standard@0.19.1

## 0.1.3

### Patch Changes

- Updated dependencies [f5fc0c0]
- Updated dependencies [f5fc0c0]
  - @mysten/wallet-standard@0.19.0
  - @mysten/sui@1.40.0

## 0.1.2

### Patch Changes

- Updated dependencies [a9f9035]
  - @mysten/sui@1.39.1
  - @mysten/wallet-standard@0.18.1

## 0.1.1

### Patch Changes

- Updated dependencies [566b9ae]
- Updated dependencies [ca92487]
- Updated dependencies [5ab3c0a]
  - @mysten/wallet-standard@0.18.0
  - @mysten/sui@1.39.0

## 0.1.0

### Minor Changes

- bda17bf: Initial Release
