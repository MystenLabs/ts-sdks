---
'@mysten/deepbook-v3': minor
---

Point Mainnet at Predict v6 `0x28d67af3…`, `deepbook_predict_orders` v3 `0x5fffcc1e…` and Sessions
v5 `0x10730ed7…`, and move the Mainnet version pins to Predict 6 and orders 3.
`packages.predictUnderlyingFees` now records Mainnet v6, so `decode.underlyingFeesUpdates` works on
Mainnet, and the Mainnet queue read asks for the market's underlying's own incentive rate
(`fee_incentive_subsidy_rate_for`). These call targets work at Mainnet's current version watermarks
(Predict 5, desk 2, Sessions 4) and keep working after the Version 6 bump to 6, 3 and 5. Releases
that still call Predict v5, orders v2 or Sessions v4 stop working at that bump.
