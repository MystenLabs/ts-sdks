---
'@mysten/pods-wallet': minor
'@mysten/dapp-kit-core': minor
---

Add `@mysten/pods-wallet`, a wallet standard adapter that lets an app connect a Sui Pods multisig
pod as its wallet. A pod only supports `sui:signAndExecuteTransaction`: a transaction becomes a
proposal in Sui Pods, and the call resolves with the result once the pod's signers execute it.

dApp Kit now registers Sui Pods by default, configurable with the new `podsWalletConfig` option of
`createDAppKit` (set it to `null` to disable the wallet). dApp Kit also lists wallets that can only
sign and execute transactions (`sui:signAndExecuteTransaction` or
`sui:signAndExecuteTransactionBlock`), not only wallets that can sign them.
