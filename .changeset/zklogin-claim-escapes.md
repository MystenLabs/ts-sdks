---
'@mysten/sui': patch
---

`decodeJwt` and `jwtToAddress` now throw if the `sub` or `aud` claim of a JWT is not a JSON string, or
has a JSON escape such as `\/`. Before, `jwtToAddress` could return an address from the decoded value.
The zkLogin circuit hashes the raw value, so that address could not sign.
