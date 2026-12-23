---
'@mysten/sui': minor
---

Add zkLogin v2 to `@mysten/sui/zklogin`. `generateNonceV2`, `genAddressSeedV2`,
`computeZkLoginAddressV2` and `jwtToAddressV2` compute the v2 nonce and address.
`getZkLoginSignatureV2`, `parseZkLoginSignatureV2`, `ZkLoginPublicIdentifierV2` and `ZkLoginSignerV2`
create and read v2 signatures. The v2 address of a user is not the v1 address.

`SignatureScheme` has the new value `ZkLoginV2` (flag `0x08`). `parseSerializedSignature` and the
verify functions accept it. A multisig does not accept v2 members yet.
