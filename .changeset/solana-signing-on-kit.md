---
"@zerodev/wallet-react-ui": minor
---

Solana signing moves onto the kit hook: `useZeroDevWalletKit().solana` (and the `namespace: 'solana'` view) now carries `signMessage`, `signTransaction`, `signAndSendTransaction` and a new `signAllTransactions`, each relayed to the connected wallet's own Wallet Standard feature and `null` while disconnected or when the wallet or account lacks the feature, plus `connection` with the Wallet Standard wallet, account, public key and chains behind them. `useSolanaWallet` and its `SolanaWalletHandle` type are removed; the members' type is exported as `SolanaSigning`. `signAllTransactions` is one wallet prompt where the wallet supports it: over WalletConnect it relays as `solana_signAllTransactions` when the wallet approved that method, one request per transaction otherwise.
