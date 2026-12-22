---
"@zerodev/wallet-react-ui": patch
---

`useZeroDevWalletKit().eip155.status` no longer reads `connecting` for minutes after the sign-up sheet closes without an EVM connection. The sheet preloads a WalletConnect pairing so a QR is ready, and wagmi reports that pending connect as `connecting` until a scan or the proposal's expiry; a host that connected a Solana wallet only, or just closed the sheet, read the EVM side as connecting all that while. With the sheet closed and no other connect open, a pending preload now reads as `disconnected`. A connect open beside it still reads `connecting`: one the kit started (its own, the kit connector's with the sign-up flow it opens, a sign-up wallet row's) for as long as it runs, and one the host started on wagmi directly until wagmi's status moves on.
