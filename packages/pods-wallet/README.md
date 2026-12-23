# `@mysten/pods-wallet`

Registers [Pods](https://app.suipods.io), the Sui multisig web app, as a wallet-standard wallet.
Each account is a pod, and its only feature is `sui:signAndExecuteTransaction`: Pods turns the
transaction into a proposal, and the call resolves once the pod's signers approve it and it
executes.

Pods can't sign personal messages or sign a transaction without executing it. Aborting the call's
`signal` stops waiting for the execution; the proposal stays open in Pods.

dApp Kit registers Pods by default, including in apps that need message signing; set
`podsWalletConfig: null` to opt out. Without dApp Kit:

```ts
import { registerPodsWallet } from '@mysten/pods-wallet';

registerPodsWallet('My app');
```

Pods joins the wallet list only once `wallet-metadata.json` on the Pods origin says it is enabled.
