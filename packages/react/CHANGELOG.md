# @zerodev/wallet-react

## 0.0.14

### Patch Changes

- 12a4adc: feat: X login. `useAuthenticateOAuth` accepts `OAUTH_PROVIDERS.X`. The login URL is checked before the popup opens: it must be `https`, on the provider's host, and carry the nonce of the session key. `verifyXLoginUrl` and `verifyOAuthLoginUrl` are exported.
- Updated dependencies [12a4adc]
  - @zerodev/wallet-core@0.0.10

## 0.0.13

### Patch Changes

- Updated dependencies [69c492f]
- Updated dependencies [0667c7a]
- Updated dependencies [27fd57f]
  - @zerodev/wallet-core@0.0.9

## 0.0.12

### Patch Changes

- a375197: Export `KERNEL_ACCOUNT_CONFIG`, the Kernel version, EntryPoint version, and
  index the connector derives every `4337` account with. The Data API derives
  the same address from the owner EOA with this config, so it is now one named
  value instead of repeated literals.

## 0.0.11

### Patch Changes

- Updated dependencies [73ab101]
  - @zerodev/wallet-core@0.0.8

## 0.0.10

### Patch Changes

- 60666a9: Send an `X-SDK-Version` header on every KMS request so ZeroDev can see which SDK package and version each project runs. Apps using the UI kit report `@zerodev/wallet-react-ui@<version>`, React apps `@zerodev/wallet-react@<version>`, and core-only apps `@zerodev/wallet-core@<version>`. Requests sent directly to Turnkey don't carry it.
- Updated dependencies [60666a9]
  - @zerodev/wallet-core@0.0.7

## 0.0.9

### Patch Changes

- 15716b2: Fix concurrent session refreshes across browser tabs. Every open tab refreshed at the same instant and sent its own stamp login, which Turnkey fails for one sub-org. Refresh now takes a cross-tab Web Lock and adopts a session another tab already refreshed. Writes of the shared key vault and session are serialized across tabs, while passkey prompts and OAuth popups stay outside the lock. The React provider clears local state if another tab signed in to a different account.
- Updated dependencies [15716b2]
  - @zerodev/wallet-core@0.0.6

## 0.0.8

### Patch Changes

- b3eaf7c: feat: `useWalletInfo` + WalletConnect compat fixes

  - New `useWalletInfo` hook: identity of the wallet behind the active wagmi
    connection. Call-compatible with AppKit's `useWalletInfo` (same name, same
    `{ walletInfo }` return shape, optional ignored namespace arg), so
    migrating from AppKit is an import swap. `walletInfo` carries
    `{ name, icon, walletId, source }`, or is `undefined` while disconnected.
    Injected wallets resolve from the
    connector, WalletConnect connections from the session's peer metadata
    (the actual wallet on the other end, resolved asynchronously), the
    embedded wallet reports `source: 'embedded'`.
  - `zustand` moved from peerDependencies to dependencies in both packages.
    The kit's store never crosses into host code, so there is no singleton to
    share — as a peer it only produced unmet-peer warnings for hosts on
    zustand 4.
  - Test mocks for wagmi's `useConnect` now match its real return shape
    (`connect`, not `mutate`), keeping the suite valid on wagmi v2 and v3.

## 0.0.7

### Patch Changes

- Updated dependencies [82781ea]
  - @zerodev/wallet-core@0.0.5

## 0.0.6

### Patch Changes

- dfb4daa: Invalidate owner-sensitive account caches and recreate destroyed session
  providers across disconnect, logout, chain switching, and re-login.
- Updated dependencies [2757a61]
  - @zerodev/wallet-core@0.0.4

## 0.0.5

### Patch Changes

- Updated dependencies [8769b2c]
  - @zerodev/wallet-core@0.0.3

## 0.0.4

### Patch Changes

- 8bd66e2: fix: the expired-session retry storm: useAuthenticators no longer retries 4xx, and an already-expired session is dropped (and re-checked on tab focus) so returning-after-expiry users re-authenticate instead of hammering the backend with a dead key. Adds isClientError / shouldRetryRequest for gating your own QueryClient retries.
- c8dceeb: fix: require a valid, non-zero owner when building the account. The wallet address is now validated before use — `getToken` throws on a missing session token, `toViemAccount` refuses a missing/malformed/zero address, and account derivation re-checks the owner.
- Updated dependencies [c8dceeb]
  - @zerodev/wallet-core@0.0.2

## 0.0.3

### Patch Changes

- 107915a: feat: default the AA bundler/paymaster URL to ?provider=ULTRA_RELAY

## 0.0.2

### Patch Changes

- 4590297: feat: support wagmi v3 (@wagmi/core/wagmi peers widened to ^2.22.0 || ^3.0.0) and move ox from a peer to a direct dependency so consumers no longer need to install it.

## 0.0.1

Initial public release.

- React hooks and a wagmi connector for ZeroDev smart embedded wallets, built on `@zerodev/wallet-core`.
- Auth hooks: `useRegisterPasskey`, `useLoginPasskey`, `useSendOTP` / `useVerifyOTP`, `useSendMagicLink` / `useVerifyMagicLink`, `useAuthenticateOAuth`.
- Wallet hooks: `useAuthenticators`, `useRefreshSession`, `useExportWallet`, `useExportPrivateKey`.
- `zeroDevWallet` connector with account modes `'7702'` (default), `'4337'`, and `'EOA'`; standard wagmi hooks (`useAccount`, `useSignMessage`, `useSendTransaction`, `wallet_sendCalls`) work after login.
- Defaults to the production ZeroDev bundler/paymaster host (`rpc.zerodev.app`).

## 0.0.1-alpha.27

### Patch Changes

- Adapt to doorway-kms backend auth changes:
  - getAuthenticators and getUserWallet now use GET with an X-Timestamp + stamp header (new `timestamp` stamp position) to match StampCheckUser
  - OTP code length and the magic-link URL template are now configured per-project on the backend; drop the client-supplied `otpCodeCustomization` /
    `emailCustomization`, the magic-link `redirectURL`, and wallet-react-ui's `magicLinkBaseUrl`
- Updated dependencies
  - @zerodev/wallet-core@0.0.1-alpha.24

## 0.0.1-alpha.26

### Patch Changes

- Updated dependencies
  - @zerodev/wallet-core@0.0.1-alpha.23

## 0.0.1-alpha.25

### Patch Changes

- feat: support passkey-less wallet setup and adjust connector types per platform
- Updated dependencies
  - @zerodev/wallet-core@0.0.1-alpha.22

## 0.0.1-alpha.24

### Patch Changes

- feat: Add React Native modules and platform-specific exports
- Updated dependencies
  - @zerodev/wallet-core@0.0.1-alpha.21

## 0.0.1-alpha.23

### Patch Changes

- Updated dependencies
  - @zerodev/wallet-core@0.0.1-alpha.20

## 0.0.1-alpha.22

### Patch Changes

- feat(react): add `mode` option to `zeroDevWallet` connector — choose between `'7702'` (default, current behavior), `'4337'` (counterfactual ERC-4337 Kernel), and `'EOA'` (plain EOA, no AA). Adds `WalletMode` type export.

## 0.0.1-alpha.21

### Patch Changes

- fix(react): switch OAuth flow to fetch + verify the Google login URL client-side (audit finding TOB-KMS-1).

  The SDK now calls `GET /oauth/google/login-url` to fetch the Google OAuth authorization URL, verifies the URL host is `accounts.google.com` and that its `nonce` query parameter equals `sha256(utf8_bytes_of(pub_key_hex))`, and only then opens the popup. A malicious or compromised backend can no longer substitute its own session pubkey at the Turnkey OIDC step.

  Requires backend on `afilios/dpl-477-implement-login-url-endpoint` or later. No public API change to `authenticateOAuth` / `useAuthenticateOAuth`. Removed exports: `buildBackendOAuthUrl`. Added exports: `fetchGoogleLoginUrl`, `verifyGoogleLoginUrl`, `generateOAuthNonce` (encoding fixed to match backend).

- fix(react): switch OAuth flow to fetch + verify the Google login URL client-side (audit finding TOB-KMS-1).

  The SDK now calls `GET /oauth/google/login-url` to fetch the Google OAuth authorization URL, verifies the URL host is `accounts.google.com` and that its `nonce` query parameter equals `sha256(utf8_bytes_of(pub_key_hex))`, and only then opens the popup. A malicious or compromised backend can no longer substitute its own session pubkey at the Turnkey OIDC step.

  Requires backend on `afilios/dpl-477-implement-login-url-endpoint` or later. No public API change to `authenticateOAuth` / `useAuthenticateOAuth`. Removed exports: `buildBackendOAuthUrl`. Added exports: `fetchGoogleLoginUrl`, `verifyGoogleLoginUrl`, `generateOAuthNonce` (encoding fixed to match backend).

- Updated dependencies
  - @zerodev/wallet-core@0.0.1-alpha.19

## 0.0.1-alpha.20

### Patch Changes

- feat(otp): switch to encrypted OTP flow (Turnkey `INIT_OTP_V3` / `VERIFY_OTP_V2`)

  The OTP code and client public key are now HPKE-sealed to a per-session enclave key before being sent to the auth proxy. A compromised proxy can no longer substitute its own public key without knowing the OTP.

  **Breaking changes** (alpha):

  - `registerWithOTP` now returns `{ otpId, otpEncryptionTargetBundle }`. Pass `otpEncryptionTargetBundle` verbatim to the verify step.
  - `useSendOTP` / `useSendMagicLink` results include `otpEncryptionTargetBundle`.
  - `useVerifyOTP` / `useVerifyMagicLink` variables now require `otpEncryptionTargetBundle`.
  - `AuthParams` `otp.verifyOtp` and `magicLink.verify` variants require `otpEncryptionTargetBundle`.
  - Auth-proxy endpoint `/v1/otp_verify` → `/v1/otp_verify_v2`; request body switched from `{otpId, otpCode, public_key}` to `{otpId, encryptedOtpBundle}`.

  Requires the doorway-kms backend running on the `upgrade_turnkey` branch (or later release that adopts `tkhq/go-sdk@v0.17.0`).

- Updated dependencies
  - @zerodev/wallet-core@0.0.1-alpha.18

## 0.0.1-alpha.19

### Patch Changes

- fix(react): preserve caller's pathname in OAuth `returnTo` so the popup lands on the same route as the parent. Previously the SDK used `window.location.origin` only, which redirected the popup to `/`. If `/` rendered a different app (or no SDK provider), the OAuth callback handler never ran and the popup hung.

## 0.0.1-alpha.18

### Patch Changes

- fix: update authenticator types to camelCase
- Updated dependencies
  - @zerodev/wallet-core@0.0.1-alpha.17

## 0.0.1-alpha.17

### Patch Changes

- feat: support get-authenticators and remove get-email api
- Updated dependencies
  - @zerodev/wallet-core@0.0.1-alpha.16

## 0.0.1-alpha.16

### Patch Changes

- feat: switch signing to validated backend endpoints
- Updated dependencies
  - @zerodev/wallet-core@0.0.1-alpha.15

## 0.0.1-alpha.15

### Patch Changes

- feat: replace cookie-based OAuth with server-side session ID
- Updated dependencies
  - @zerodev/wallet-core@0.0.1-alpha.14

## 0.0.1-alpha.14

### Patch Changes

- Add optional `otpCodeCustomization` parameter to OTP and magic link send flows for configuring code length (6-9) and alphanumeric mode
- Updated dependencies
  - @zerodev/wallet-core@0.0.1-alpha.13

## 0.0.1-alpha.13

### Patch Changes

- feat: expose applySettings on iframe stamper and accept iframeStyles in export actions
- Updated dependencies
  - @zerodev/wallet-core@0.0.1-alpha.12

## 0.0.1-alpha.12

### Patch Changes

- fix: resolve session token dynamically so signing survives session refresh
- Updated dependencies
  - @zerodev/wallet-core@0.0.1-alpha.11

## 0.0.1-alpha.11

### Patch Changes

- Updated dependencies
  - @zerodev/wallet-core@0.0.1-alpha.10

## 0.0.1-alpha.10

### Patch Changes

- fix: use session.token for getUserEmail auth headers
- Updated dependencies
  - @zerodev/wallet-core@0.0.1-alpha.9

## 0.0.1-alpha.9

### Patch Changes

- Updated dependencies
  - @zerodev/wallet-core@0.0.1-alpha.8

## 0.0.1-alpha.8

### Patch Changes

- fix: use internal state for get user email

## 0.0.1-alpha.7

### Patch Changes

- Add OTP authentication via Turnkey Auth Proxy
- Add OAuth backend PKCE flow
- Add getUserEmail method and React hook
- Fix passkey login endpoint
- Fix signature verification with JSON canonicalization
- Rename turnkeySession to session in OAuth response
- Updated dependencies
  - @zerodev/wallet-core@0.0.1-alpha.7

## 0.0.1-alpha.6

### Patch Changes

- feat: Added private key export feature
- Updated dependencies
  - @zerodev/wallet-core@0.0.1-alpha.6

## 0.0.1-alpha.5

### Patch Changes

- refactor: Simplify chain state management by replacing chainIds array with activeChainId

## 0.0.1-alpha.4

### Patch Changes

- fix: kernel instance reinitialisation

## 0.0.1-alpha.3

### Patch Changes

- fix: removed lazy initialization of ZD wallet core

## 0.0.1-alpha.2

### Patch Changes

- Updated dependencies
  - @zerodev/wallet-core@0.0.1-alpha.5

## 0.0.1-alpha.1

### Patch Changes

- feat: changed default aaUrl to staging url

## 0.0.1-alpha.0

### Patch Changes

- feat: @zerodev/wallet-react initial release
- Updated dependencies
  - @zerodev/wallet-core@0.0.1-alpha.4
