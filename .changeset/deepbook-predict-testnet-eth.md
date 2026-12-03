---
'@mysten/deepbook-v3': minor
---

Add ETH to the Testnet Predict config as `underlyings.ETH` (Propbook underlying 2, Pyth Lazer feed
2, Block Scholes base asset ETH), next to BTC. Mainnet is unchanged.

`read.markets()` now reports which underlying each market prices: `underlying` is the config
symbol (`'BTC'`, `'ETH'`, or null when the config does not list it) and `propbookUnderlyingId` is
the on-chain id. Underlyings share expiries, so choose markets by `underlying` as well as by
`expiryMs`.
