# @zerodev/wallet-data

## 0.3.1

### Patch Changes

- Updated dependencies [12a4adc]
- Updated dependencies [12a4adc]
  - @zerodev/wallet-core@0.0.10
  - @zerodev/wallet-react@0.0.14

## 0.3.0

### Minor Changes

- d781f0b: feat: `baseUrl` is optional and defaults to the hosted Data API, exported as `DEFAULT_DATA_API_URL`. `useTransactionHistory()` and `getTransactionHistory(config)` work with no parameters.

## 0.2.0

### Minor Changes

- 672dcb0: feat: take `@zerodev/data-api-contract` 0.5.0. `DATA_API_CHAINS`, `dataApiChainId` and `eip155ChainId` are exported, so an app can go from a wagmi chain id to a Data API chain id and back. Unparsed history items now carry an `id`, and a page can carry `hasMore`. Requires a Data API that sends `id` on unparsed items.

### Patch Changes

- 672dcb0: fix: `DataApiError.message` ends with the reason the Data API gave, for example `Data API request failed with status 400: invalid chainIds`. The reason was only in `body`.

## 0.1.1

### Patch Changes

- Updated dependencies [69c492f]
- Updated dependencies [0667c7a]
- Updated dependencies [27fd57f]
  - @zerodev/wallet-core@0.0.9
  - @zerodev/wallet-react@0.0.13

## 0.1.0

### Minor Changes

- 2ebaa90: Add the optional `@zerodev/wallet-data` package with session-key-stamped Data
  API actions and TanStack Query hooks. Transaction history uses the shared Data
  API payload and response contracts without adding Data API code to wallet-core
  or wallet-react.
- 2ebaa90: `useTransactionHistory` returns `refresh()` and `waitForTransaction(txHash)`. `refresh()` refetches every loaded page and asks the Data API to skip its cache for page 1, which spends one lookup from the monthly budget. `waitForTransaction` resolves `true` once the hash is in a loaded page, polling at most 6 times over about 51 s, and resolves `false` on timeout, unmount, or a spent monthly budget. Mount, focus and `staleTime` refetches still use the server cache. `getTransactionHistory` accepts `fresh` on a first page; `fresh` with `next` does not typecheck. Requires a Data API that supports `fresh`.
- 2ebaa90: Transaction history treats a 429 whose body reports `reason: 'quota_exhausted'` as final: no retry, and no refetch on mount, focus or reconnect until the query is reset. `isQuotaExhaustedError` is exported so hosts can tell it apart from a transient throttle. A 429 or 503 is retried once only when Retry-After is at most 30 s away; a longer wait is no longer shortened to 30 s. `useTransactionHistory` defaults `staleTime` to 30 s, so mounting, refocusing and reconnecting no longer refetch every loaded page. A connection that breaks while the response body is read is retried like any other network failure. `transactionHistoryRetry`, `transactionHistoryRetryDelay` and `transactionHistoryQueryKey` are exported for hosts that run their own query or reset the hook's cache. `useTransactionHistory` returns `isLoadMoreError` and `isRefreshError`, which tell a failed next page from a failed refresh on every `@tanstack/react-query` 5.
- 2ebaa90: Exports the Data API contract fixtures from `@zerodev/wallet-data/fixtures`
  for tests and stories: one transaction history item per shape the API
  produces, keyed by a stable id. Also re-exports the
  `TransactionHistoryCollection` type. The subpath also re-exports `KERNEL_ACCOUNT_FIXTURE`, the owner EOA and Kernel address the Data API derives with the connector's Kernel config.

### Patch Changes

- 2ebaa90: `DATA_API_CHAIN_IDS` now lists 45 chains, every EVM chain both ZeroDev and the Data API's upstream serve, up from 3. `DataApiChainId` widens with it. A transaction-history request without `chainIds` spans every chain of its environment. Code that builds an exhaustive `Record<DataApiChainId, ...>` must add the new keys.
- 2ebaa90: Picks up the Data API contract with `transfers` and `approvals` on a transaction-history item, and exports `TransactionHistoryTransfer` and `TransactionHistoryApproval`. `TransactionHistoryNft` gains a required `address`, and an NFT approval a `revoked` flag. A transfer or approval of a kind the contract does not know is dropped instead of failing the page. A self-paid user operation now carries a network fee in `fees.network` instead of showing its gas payment as the asset, and a batch carries the total of its token.
- 2ebaa90: Transaction history is only for the ZeroDev embedded wallet. With any other wallet connected, `getTransactionHistory` throws the new `UnsupportedWalletError` before it reads the session or sends a request, and `useTransactionHistory` returns `unsupportedWallet: true` and fetches nothing. `getTransactionHistory` no longer takes a `connector`: it uses the connected wallet.
- Updated dependencies [a375197]
  - @zerodev/wallet-react@0.0.12
