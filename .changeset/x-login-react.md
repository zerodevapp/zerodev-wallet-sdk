---
"@zerodev/wallet-react": patch
---

feat: X login. `useAuthenticateOAuth` accepts `OAUTH_PROVIDERS.X`. The login URL is checked before the popup opens: it must be `https`, on the provider's host, and carry the nonce of the session key. `verifyXLoginUrl` and `verifyOAuthLoginUrl` are exported.
