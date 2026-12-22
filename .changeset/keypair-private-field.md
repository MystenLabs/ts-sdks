---
'@mysten/sui': patch
---

`Ed25519Keypair`, `Secp256k1Keypair`, `Secp256r1Keypair`, `Secp384r1Keypair` and `MLDSA65Keypair` now
hold their key in a `#private` field, so `JSON.stringify`, `structuredClone` and `util.inspect` no
longer include the secret key. A method called on a keypair through a `Proxy`, such as a Vue
`reactive` object, now throws: keep the keypair outside the proxy, for example with Vue's `markRaw`
or `shallowRef`.
