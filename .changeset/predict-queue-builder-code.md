---
'@mysten/deepbook-v3': minor
---

Predict queued orders can name a builder code. `queueTx.enqueueExactQuantity`, `enqueueExactAmount`, `enqueueExactCost` and `enqueueRedeemOpen` take an optional `builder: { codeId, feePerContractRaw }`, and the matching `SessionsContract.enqueue*` wrappers take `builder: { codeId, feePerContract }`. Either calls the `enqueue_*_with_builder` form. `SessionsContract` adds `approveSessionBuilder` and `sessionBuilder`.
