---
"@zerodev/wallet-react-ui": minor
---

The kit is composed from registered chain adapters. `zeroDevWallet({ adapters })` takes the adapters beside the EVM side wagmi provides, `[solanaAdapter()]` by default; each contributes a slice to the kit store and an adapter to `useZeroDevWalletKit`, and the cross-namespace `connect` and `disconnect` iterate them. The Solana network declaration moves from `zeroDevWallet({ solana })` to `solanaAdapter({ networks, defaultChain })`. `adapters: []` gives an EVM-only kit. The contract a new namespace is written to is exported: `KitAdapterDefinition`, `KitAdapterPlugin`, `AdapterConnectionSlice`, with `KitNamespace` now the keys of `KitNamespaceMembersMap` and `KitWalletMap` and `KitAdapterSlices` as the other augmentable maps.
