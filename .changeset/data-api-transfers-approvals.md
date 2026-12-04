---
'@zerodev/wallet-data': patch
---

Picks up the Data API contract with `transfers` and `approvals` on a transaction-history item, and exports `TransactionHistoryTransfer` and `TransactionHistoryApproval`. `TransactionHistoryNft` gains a required `address`, and an NFT approval a `revoked` flag. A transfer or approval of a kind the contract does not know is dropped instead of failing the page. A self-paid user operation now carries a network fee in `fees.network` instead of showing its gas payment as the asset, and a batch carries the total of its token.
