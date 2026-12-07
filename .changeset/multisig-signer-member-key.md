---
'@mysten/sui': patch
---

`MultiSigSigner` matches member signers by their public key instead of their address. A signer whose `toSuiAddress()` is an account it signs for as an alias, or a legacy-address zkLogin signer, can now be a member.
