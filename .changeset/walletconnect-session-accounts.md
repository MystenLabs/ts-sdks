---
'@mysten/walletconnect-wallet': patch
---

Connect to wallets that don't implement `sui_getAccounts` (such as Binance Wallet) by reading the
approved accounts from the WalletConnect session. Accounts found this way have no public key.
