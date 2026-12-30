---
"@zerodev/wallet-react-ui": minor
---

A Solana network model. `zeroDevWallet({ solana: { networks, defaultChain } })` declares the clusters the app runs on (`solanaMainnet`, `solanaDevnet`, `solanaTestnet` are exported; spread one to set its `rpcUrl`) and the one signing targets by default; omitted, mainnet and devnet with mainnet current, as before. `useZeroDevWalletKit().solana` carries `chain`, `networks` and `switchChain`: app-side selection, as AppKit's active network is, not persisted and not a wallet switch. The signing members default to `chain` instead of the connected account's first chain, and a call on a chain the account does not list rejects before the wallet is asked. The WalletConnect proposal lists the declared networks, testnet included when declared, and the session wrapper re-reads its accounts on the wallet's `chainChanged`. A bad declaration (no networks, a duplicate, a default that is not declared) fails at config time with its message.
