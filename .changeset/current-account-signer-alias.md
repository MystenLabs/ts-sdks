---
'@mysten/dapp-kit-core': patch
---

`CurrentAccountSigner` now works for accounts that sign through an address alias. `toSuiAddress()` returns the connected account's address, and `getPublicKey()` returns the key the wallet reports without requiring it to derive that address. `new CurrentAccountSigner(dAppKit)` now type-checks for a dApp Kit created with typed networks.
