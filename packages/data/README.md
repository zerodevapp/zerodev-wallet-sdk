# `@zerodev/wallet-data`

Signed ZeroDev Data API queries and TanStack Query hooks. Install this package
only when an application uses Data API features; `wallet-core` and
`wallet-react` do not import it. Its peer dependencies are `wagmi`,
`@tanstack/react-query` 5, and the ZeroDev wallet packages. It
ships its own `zod` 4 for the shared contract's schemas, so a host on zod 3 is
unaffected.

## Transaction history

Works only for the ZeroDev embedded wallet: the address KMS manages for the
signed-in user (its Kernel account in 4337 mode). There is no address
parameter. With any other wallet connected, no request is sent:
`useTransactionHistory` returns `unsupportedWallet: true`,
`getTransactionHistory` throws `UnsupportedWalletError`, and `<TxHistory />`
says history is not available for this wallet.

```ts
import { useTransactionHistory } from '@zerodev/wallet-data'

const history = useTransactionHistory({ environment: 'mainnet' })

const items = history.data?.pages.flatMap((page) => page.items) ?? []
```

The same query is available outside React hooks when a Wagmi config is already
available:

```ts
import { getTransactionHistory } from '@zerodev/wallet-data'

const firstPage = await getTransactionHistory(config, {
  environment: 'mainnet',
})
```

`useTransactionHistory` reads the active ZeroDev connector's dapp-facing
account, stamps every page request with its current P-256 session key, and uses
the opaque `next` cursor for `fetchNextPage`.
Every request sends that account as `X-Wallet-Address`, and the stamp signs it
as `walletAddress`. The server accepts it only if it is the KMS wallet or the
Kernel account derived from it.

`imageUri` and `iconUri` on an item are third-party URLs, passed through from
the Data API's upstream provider. Render them with a fallback: the host can
be blocked by your Content Security Policy, and an image can be missing.
Your policy's `connect-src` must include the Data API origin,
`https://data-api.zerodev.app` by default.

### Filtering by chain

Pass `chainIds` to restrict the feed to specific chains. The filter is part of
the feed identity, so changing it starts a new query rather than appending to
the current one.

```ts
import { useTransactionHistory } from '@zerodev/wallet-data'

const history = useTransactionHistory({
  chainIds: ['ethereum', 'arbitrum'],
})
```

`DATA_API_CHAIN_IDS` lists every accepted value; chains that belong to the other
environment are rejected with a 400. An empty `chainIds` array is a programmer
error: it throws a `TypeError` before anything is signed or sent. Omit the
parameter to query every chain. The client sends `chainIds` on every page, but
the server ignores it whenever `next` is present and follows the cursor instead.

### Working with wagmi chains

Wagmi and viem identify a chain by its number. The Data API uses the ids in
`DATA_API_CHAIN_IDS`, and they cannot be guessed from the number or the name:
Sepolia is `ethereum-sepolia`. `DATA_API_CHAINS` maps each id to its
environment and its EIP-155 chain id, and two helpers convert between them.

```ts
import { dataApiChainId, eip155ChainId } from '@zerodev/wallet-data'

dataApiChainId(11155111) // 'ethereum-sepolia'
dataApiChainId(31337) // undefined: the Data API has no history for this chain

eip155ChainId('arbitrum') // 42161
eip155ChainId(item.chainId) // undefined for a chain newer than this package
```

### Refreshing and waiting for a transaction

Ordinary loads (mount, focus, and refetches after the 30 s `staleTime`) are
answered from the server cache. `refresh()` refetches every loaded page and
fetches page 1 past the server cache, which spends one lookup from the
monthly budget.

`waitForTransaction(hash)` resolves `true` once the hash is in the list. It
checks the loaded pages first, then refreshes at most 6 times over about 51 s.
It resolves `false` on timeout, on unmount, or when the monthly budget is
spent.

```tsx
const history = useTransactionHistory()
const { sendTransactionAsync } = useSendTransaction()

async function send() {
  const hash = await sendTransactionAsync({ to, value })
  await history.waitForTransaction(hash)
}

<button onClick={() => history.refresh()}>Refresh</button>
```

With `wallet_sendCalls`, wait for the receipt's `transactionHash`, not the call
id. Both methods need a Data API that supports `fresh`; an older one answers
400.

`hasNextPage` is `true` whenever the last page has a `next` cursor. The Data
API sends one on any page that has items, so it can lead to an empty page.
Each page also has `hasMore`, the Data API's best estimate of whether `next`
leads to more items. Read `data.pages.at(-1)?.hasMore !== false` before
offering a Load more control. A Data API that predates the flag leaves it out.

`isLoadMoreError` is `true` when the last `fetchNextPage` failed, and
`isRefreshError` when a refetch or `refresh()` failed with pages loaded. Use
them instead of TanStack's `isFetchNextPageError` and `isRefetchError`, which
tell the two apart only from TanStack Query 5.36.0.

### Using your own query

`useTransactionHistory` applies a retry policy that never retries a 401 or a
spent monthly budget, and retries a network failure or a 502 twice. To call
`getTransactionHistory` from your own TanStack query, pass the same policy:

```ts
import {
  getTransactionHistory,
  transactionHistoryRetry,
  transactionHistoryRetryDelay,
} from '@zerodev/wallet-data'

useQuery({
  queryKey: ['my-history', address],
  queryFn: ({ signal }) => getTransactionHistory(config, { signal }),
  retry: transactionHistoryRetry,
  retryDelay: transactionHistoryRetryDelay,
})
```

To reset or invalidate the hook's cache, build its key with
`transactionHistoryQueryKey` from the same values the hook receives. Treat the
returned array as opaque: its contents can change between releases.

```ts
import { transactionHistoryQueryKey } from '@zerodev/wallet-data'

queryClient.resetQueries({
  queryKey: transactionHistoryQueryKey({
    walletAddress: address,
    environment: 'mainnet',
  }),
})
```

### Using another Data API

Requests go to `DEFAULT_DATA_API_URL`, the hosted Data API. Pass `baseUrl` to
`useTransactionHistory`, `getTransactionHistory` and
`transactionHistoryQueryKey` to use another origin, for example a staging or
local one. It must be an origin with no path.

Transaction history is in Alpha: the API and the limits can change between
releases.

## Test fixtures

`@zerodev/wallet-data/fixtures` re-exports the Data API contract's fixtures: one
transaction history item per shape the API produces, keyed by a stable id, for
tests and stories.

```ts
import {
  TRANSACTION_HISTORY_FIXTURES,
  TRANSACTION_HISTORY_FIXTURE_IDS,
} from '@zerodev/wallet-data/fixtures'

const approval = TRANSACTION_HISTORY_FIXTURES.approveUnlimited
```

Ids are never removed. The values behind them are test data and may change in
any release to track the API. The subpath is its own module graph, so importing
the root entry never loads the fixtures.
