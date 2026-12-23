---
"@zerodev/wallet-react-ui": minor
---

Solana reads. The network presets carry a public RPC endpoint as `rpcUrl` (PublicNode for mainnet, since the Foundation's endpoint refuses app traffic; the Foundation's for devnet and testnet; set your own for production, the public ones rate-limit), `kit.solana.network` is the current cluster's network object, and three hooks read over it: `useSolanaBalance()` and `useSolanaTokenBalances()` for the connected account's SOL and Token / Token-2022 balances through TanStack Query, keyed on the endpoint so a `switchChain` refetches, and `useSolanaRpc()` for the endpoint with a minimal JSON-RPC `request`. The kit ships no Solana client library; hand `useSolanaRpc().url` to `@solana/kit` or web3.js for one. `SolanaRpcError` carries the JSON-RPC code; `formatSol` turns lamports into an exact decimal string.
