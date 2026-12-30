---
"@zerodev/wallet-react-ui": patch
---

feat: `SignUp.X`, an X login row for a composed sign-up page. `SignUp.Default` does not include it, because the project needs its own verified X app. Like the other embedded-wallet rows, it renders nothing while the embedded wallet is signed in. The `AuthMethod` type includes `'x'`.
