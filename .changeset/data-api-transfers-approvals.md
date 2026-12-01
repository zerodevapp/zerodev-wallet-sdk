---
'@zerodev/wallet-data': patch
---

Picks up the Data API contract with `transfers` and `approvals` on a transaction-history item, and exports `TransactionHistoryTransfer` and `TransactionHistoryApproval`. `TransactionHistoryNft` gains a required `address`. A self-paid user operation now carries its gas payment as `fees.network`, and a batch carries the total of its token.
