---
"@zerodev/wallet-data": patch
---

fix: `DataApiError.message` ends with the reason the Data API gave, for example `Data API request failed with status 400: invalid chainIds`. The reason was only in `body`.
