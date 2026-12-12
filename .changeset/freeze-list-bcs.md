---
'@mysten/sui': minor
'@mysten/wallet-standard': minor
'@mysten/wallet-sdk': patch
---

Decode the coin regulation variants that Sui protocol v146 puts on chain:
`EndOfEpochTransactionKind::FreezeListCreate` and the `FrozenAddress { seizedFrom, seizeAuth }`
funds withdrawal source. BCS, the transaction input schema, and the gRPC and GraphQL clients read
and write both, and the gRPC types and GraphQL schema are regenerated to include them. Coin and gas
selection count a `FrozenAddress` withdrawal against the seized address.

The deprecated JSON-RPC wallet-standard types and the wallet-sdk JSON-RPC mappers represent the new
withdrawal source as `{ frozenAddress: { seizedFrom, seizeAuth } }`.
