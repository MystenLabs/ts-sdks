---
'@mysten/sui': patch
---

`Secp384r1Keypair` now holds its key in a `#private` field, so `JSON.stringify`, `structuredClone`
and `util.inspect` no longer include the secret key.
