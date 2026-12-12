---
'@mysten/sui': minor
---

Add `AccountSigner` to `@mysten/sui/cryptography`, which signs for an account with the key of one of its address aliases. Its `toSuiAddress()` returns the account's address. Every `Signer` also gets `forAddress(address)`, which returns an `AccountSigner` for that address.
