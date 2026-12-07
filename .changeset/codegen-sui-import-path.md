---
'@mysten/codegen': minor
---

Add `suiImportPath` to set where generated code imports the Sui SDK from, including a relative path for code generated inside `@mysten/sui`, and `pruneUtils` to emit only the `utils/index.ts` helpers the generated code uses.
