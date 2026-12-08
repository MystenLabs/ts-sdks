---
'@mysten/deepbook-v3': minor
---

Predict Version 6 per-underlying fee schedules. Testnet now calls Predict v11, `deepbook_predict_orders` v6 and Sessions v10, and the version mirrors move to 6 and 3 (`PREDICT_PACKAGE_VERSION`, `ORDER_FLOW_PACKAGE_VERSION`), with Testnet pinned at 6 and 3 and Mainnet still at 5 and 2. On a Version 6 call target, `read.queue(m).protocol.feeIncentiveSubsidyRate` is the market's underlying's own rate (`fee_incentive_subsidy_rate_for`). Adds `read.underlyingFees(symbol)` for the fee terms new markets on an underlying get, `decode.underlyingFeesUpdates` for `UnderlyingFeesUpdated`, `packages.predictUnderlyingFees`, and the regenerated `set_underlying_fees` / `remove_underlying_fees` bindings. `cost.feeIncentiveSubsidy` and the `cost` previews now assume no subsidy when the rate is omitted, instead of 20%.
