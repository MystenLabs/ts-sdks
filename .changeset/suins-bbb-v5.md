---
'@mysten/suins': patch
---

Point the mainnet `bbb.packageId` at `suins_bbb` v5. Swaps through earlier versions abort, because
they are linked to Aftermath and Cetus package versions that those DEXes have disabled.
