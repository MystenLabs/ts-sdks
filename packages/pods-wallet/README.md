# `@mysten/pods-wallet`

A [Wallet Standard](https://docs.sui.io/standards/wallet-standard) adapter that lets an app use a
[Sui Pods](https://app.suipods.io) pod (a multisig account) as its wallet.

When the app asks the pod to sign and execute a transaction, Sui Pods turns it into a proposal that
the pod's signers approve. The returned promise resolves once the pod executes the proposal, with
the same result shape any wallet returns from `sui:signAndExecuteTransaction`.

dApp Kit registers Sui Pods by default, so apps using `@mysten/dapp-kit-core` or
`@mysten/dapp-kit-react` do not need this package directly.

## Usage

```ts
import { registerPodsWallet } from '@mysten/pods-wallet';

const { wallet, unregister } = registerPodsWallet('My App');
```

`registerPodsWallet(name, options?)` takes:

- `name`: the name of your app, shown to the pod's signers in Sui Pods.
- `options.origin` (optional): the origin of the Sui Pods app. Defaults to `https://app.suipods.io`.
- `options.apiUrl` (optional): the base URL of the Sui Pods API. Defaults to
  `https://api.suipods.io`.

## Supported features

- `standard:connect`, `standard:disconnect`, `standard:events`
- `sui:signAndExecuteTransaction`

A pod cannot sign without executing and does not sign personal messages, so `sui:signTransaction`,
`sui:signTransactionBlock` and `sui:signPersonalMessage` are not available.

Waiting for a proposal honours the `signal` passed to `signAndExecuteTransaction`, and disconnecting
aborts every pending wait.
