---
"@zerodev/wallet-data": minor
---

feat: take `@zerodev/data-api-contract` 0.5.0. `DATA_API_CHAINS`, `dataApiChainId` and `eip155ChainId` are exported, so an app can go from a wagmi chain id to a Data API chain id and back. Unparsed history items now carry an `id`, and a page can carry `hasMore`. Requires a Data API that sends `id` on unparsed items.
