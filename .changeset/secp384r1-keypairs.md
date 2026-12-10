---
'@mysten/sui': minor
---

Add Secp384r1 (NIST P-384 ECDSA) keypairs and public keys at `@mysten/sui/keypairs/secp384r1`, with
signature scheme flag `0x08`, 48-byte `suiprivkey` secret keys, and Secp384r1 members in multisig.
Sui networks do not accept Secp384r1 signatures yet.
