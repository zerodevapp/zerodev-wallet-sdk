---
'@zerodev/wallet-react-ui': minor
---

`<TxHistory />` now shows the connected ZeroDev wallet's real transaction
history from the Data API, with a details page for each transaction. The
`History` list view, the `TransactionDetails` view, the `TxHistoryView` screen
that `TxHistory` renders over its fetch, `toTxHistoryEntry`, and the
`HistoryFeed` type are exported for custom layouts and custom data sources. A ready `HistoryFeed` can
carry `loadMoreError`, so the list stays rendered when loading the next page
fails.

A line above the list shows how old the first page is ("Updated 2 min ago",
from the response's `cache.fetchedAt`) and offers Refresh, which fetches the
first page past the Data API cache. Each refresh spends one lookup from the
wallet's monthly budget, so the button locks for 10 seconds after a click and
is hidden, with Load more, once the budget is spent or the session has expired.
Refresh and Load more wait for each other, since either request would cancel
the other. A failed refresh or background refetch keeps the list and shows the
error in that line instead of replacing the list.
A ready `HistoryFeed` requires `refreshing` and `refresh`, and can carry
`updatedAt` and `refreshError`.

With no wallet connected, `TxHistory` asks the user to sign in once wagmi has
finished restoring any saved session; `HistoryFeed` has a `disconnected` member
for it. A first page with no row to show still offers Load more when the server
has more pages.

**Breaking:** `TxHistory` no longer accepts `entries` or `onSelectEntry`. It
requires a `dataApi` prop (`{ baseUrl, environment?, chainIds? }`) and owns the
fetch and the details step. The `TxHistoryStep` type is removed.
`TxHistoryEntry` replaces `chainName` and `chainIconUrl` with
`chain: { name, iconUri? }`, renames `timestamp` to `timestampMs`, drops `destChainName` and `destChainIconUrl`, and
makes `value` optional. `@zerodev/wallet-data` is a new dependency and
installs with this package; there are no new peer dependencies, but the
`@tanstack/react-query` peer now starts at 5.100.0.

Rows and the details hero describe what came in when a transaction has two
sides (a swap, or a mint paid in a token), so a paid mint headlines the NFT and
the details page shows a card for each side. An approval shows its allowance,
"Unlimited" for the max uint, and a revoke shows the bare unit. A collection
approval shows the collection name. An NFT held in quantity carries a count.

The details page is headed by the row's title, so a sent and a received
transaction no longer look alike. A row keeps its token unit visible while a
long amount truncates (`TxHistoryEntry.unit`). USD values under a cent read as
"<$0.01". A 401 error no longer offers "Try again", since only a new sign-in
fixes an expired session. A spent monthly Data API budget reads "Transaction history is
unavailable until next month" and offers no retry either.

Rows show the asset's image with the operation as a badge, falling back to the
operation glyph (`TxHistoryEntry.imageUri`). A token
without a symbol reads "Unknown token" and the details page lists its
contract address. The details hero shows initials when an asset has no image
and the operation icon when a transaction has no asset. A bid with no asset
reads "Placed bid".
