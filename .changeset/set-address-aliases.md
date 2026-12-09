---
'@mysten/sui': minor
---

Add `setAddressAliases` in the new `@mysten/sui/aliases` subpath. It sets an account's address alias set to the given public keys and addresses, enabling the set first when needed, and throws before asking anyone to sign when the options or the account's alias set don't allow the update. `run()` signs and executes each step, checking each signature's key first; `prepare()` and the step methods let wallets submit the steps themselves. Every transaction is signed by a key that is still an alias after it executes.

Export `SUI_ADDRESS_ALIAS_STATE_OBJECT_ID` from `@mysten/sui/utils`.
