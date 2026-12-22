---
"@zerodev/wallet-react-ui": patch
---

feat: re-export `useTransactionHistory`, `dataApiChainId`, `eip155ChainId`, `DataApiChainId` and `DataApiEnvironment` from `@zerodev/wallet-data`, and name the `dataApi` prop type `TxHistoryDataApi`. An app that renders `TxHistory` can call the hook with the same object, for example to `waitForTransaction` after sending, without installing a second package.
