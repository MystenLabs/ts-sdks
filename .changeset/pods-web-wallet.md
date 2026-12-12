---
'@mysten/pods-wallet': minor
'@mysten/window-wallet-core': minor
'@mysten/dapp-kit-core': minor
---

Add Pods, the multisig web wallet, and list it in dApp Kit by default.

`@mysten/pods-wallet` registers a wallet whose accounts are pods. It supports
`signAndExecuteTransaction` only: the Pods window proposes the transaction, and the call resolves
once the pod's signers approve it and it executes, which can take days. Aborting the call's `signal`
stops the wait; the proposal stays open in Pods. Pods joins the wallet list only once
`/wallet-metadata.json` on the Pods origin says it is enabled, so it can be switched off without a
release.

`@mysten/window-wallet-core` adds the `sign-and-execute-transaction-proposed` answer, for wallets
whose transactions run once others approve them.

`@mysten/dapp-kit-core` registers Pods by default, including in apps that need
`signPersonalMessage` or `signTransaction`, which a pod can't do. Apps that need those, to sign users
in for example, can set `podsWalletConfig: null`. dApp Kit now also lists wallets that can only sign
and execute transactions.
