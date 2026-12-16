---
"@zerodev/wallet-react-ui": patch
---

fix: `TxHistory` hides **Load more** when the last page has `hasMore: false`. The Data API sends a `next` cursor on any page that has items, so a wallet with fewer than 100 transactions got a button that loaded an empty page. `useTransactionHistory` is unchanged, and `hasNextPage` still follows `next`.
