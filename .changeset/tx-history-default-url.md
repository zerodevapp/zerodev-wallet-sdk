---
"@zerodev/wallet-react-ui": minor
---

feat: `TxHistory` works without a Data API URL. `dataApi` and `dataApi.baseUrl` are optional, so `<TxHistory />` shows mainnet history and `<TxHistory dataApi={{ environment: 'testnet' }} />` shows testnet history.
