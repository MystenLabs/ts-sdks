---
'@mysten/sui': patch
---

`MultiSigSigner` matches member signers by their public key instead of `toSuiAddress()`, so a signer whose address is an account it signs for as an alias can be a member.
