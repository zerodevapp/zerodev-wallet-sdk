---
"@zerodev/wallet-data": patch
---

Transaction history is only for the ZeroDev embedded wallet. With any other wallet connected, `getTransactionHistory` throws the new `UnsupportedWalletError` before it reads the session or sends a request, and `useTransactionHistory` returns `unsupportedWallet: true` and fetches nothing. `getTransactionHistory` no longer takes a `connector`: it uses the connected wallet.
