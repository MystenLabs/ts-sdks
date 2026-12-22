---
'@mysten/sui': patch
---

`isValidSignature`, `isValidPersonalMessageSignature` and `isValidTransactionSignature` now return
`false` for a signature that parses and makes offline verification throw, such as an Ed25519
signature that is one byte short or a multisig whose bitmap selects a member that does not exist.
`verifySignature`, `verifyPersonalMessageSignature` and `verifyTransactionSignature` report the same
signatures as invalid. A zkLogin signature verified offline still throws, and so does an argument of
the wrong type, such as a base64 string passed as the transaction bytes.
