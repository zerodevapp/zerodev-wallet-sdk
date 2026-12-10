---
"@zerodev/wallet-core": patch
---

Add server wallets in beta through a new `@zerodev/wallet-core/server` entry. `createZeroDevServerWallet` lets a backend that holds an agent key create wallets and addresses, list them, and sign through a viem account that works as a Kernel signer in 4337 and 7702 mode. `toViemAccount` takes an `address` and an optional `getToken`, and `token` is optional on the sign actions.

Server wallets are in beta. The API can change in any release, and requests fail with 403 until your team has beta access. To get access, see https://docs.zerodev.app/wallets/server-wallets/getting-started
