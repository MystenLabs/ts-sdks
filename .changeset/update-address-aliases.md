---
'@mysten/sui': minor
---

Add `updateAddressAliases` in the new `@mysten/sui/aliases` subpath. It adds signers to an account's address alias set and removes addresses from it, enabling the set first when needed. It skips what's already done, so running an update again finishes it or does nothing. It checks the update before any transaction, and every transaction is signed by a key that is still an alias after it executes.

Export `SUI_ADDRESS_ALIAS_STATE_OBJECT_ID` from `@mysten/sui/utils`.
