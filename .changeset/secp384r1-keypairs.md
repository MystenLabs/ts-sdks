---
'@mysten/sui': minor
---

Add Secp384r1 (NIST P-384 ECDSA) keypairs and public keys at `@mysten/sui/keypairs/secp384r1`, with
signature scheme flag `0x09`, 48-byte `suiprivkey` secret keys, and Secp384r1 members in multisig.
`decodeSuiPrivateKey` now rejects a secret key whose length does not match its scheme.
