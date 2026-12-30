# @zerodev/wallet-core

## 0.0.10

### Patch Changes

- 12a4adc: feat: `getOAuthLoginUrl` accepts `provider: 'x'`, which fetches the X login URL.

## 0.0.9

### Patch Changes

- 69c492f: feat: email OTP and magic-link logins verify the code through the KMS (`POST /auth/verify/otp`) and log in with a stamp login in the user's sub-org, instead of verifying with the Turnkey Auth Proxy and logging in with `login/otp`. The verification token never reaches the client: the KMS keeps it and the session key's login stamp carries an alias of it. The `verifyOtp` and magic-link `verify` results of `auth()` now carry the user's registration (`subOrganizationId`, `userId`, `walletAddresses`) with the `session`. Needs a KMS whose Turnkey policy allows it to verify OTPs (DPL-950).
- 0667c7a: feat: `verifyOTP` action, which verifies an OTP through the KMS (`POST /auth/verify/otp`) and returns the user's registration with an alias of the verification token. `loginWithStamp` takes an optional `sessionToken` (the alias, carried by the stamp) and `stamper` override, and now sends `organizationId` in the request body as well as signing it. The SDK's email login keeps using the Auth Proxy until the next release; the new route needs the KMS policy rollout (DPL-950) before it works.
- 27fd57f: refactor: remove the Turnkey Auth Proxy client and the legacy OTP login, which the KMS `verify/otp` route replaced. Removed from the package root and the `./actions` entry point: `loginWithOTP`, `LoginWithOTPParameters`, `LoginWithOTPReturnType`, `getAuthProxyConfigId` and `GetAuthProxyConfigIdReturnType`; removed from `ZeroDevWalletActions`: `loginWithOTP` and `getAuthProxyConfigId`. `createAuthProxyClient`, `buildClientSignature` and `derToRawSignature` were internal and are gone too.

## 0.0.8

### Patch Changes

- 73ab101: Add server wallets in beta through a new `@zerodev/wallet-core/server` entry. `createZeroDevServerWallet` lets a backend that holds an agent key create wallets and addresses, list them, and sign through a viem account that works as a Kernel signer in 4337 and 7702 mode. `toViemAccount` takes an `address` and an optional `getToken`, and `token` is optional on the sign actions.

  Server wallets are in beta. The API can change in any release, and requests fail with 403 until your team has beta access. To get access, see https://docs.zerodev.app/wallets/server-wallets/getting-started

## 0.0.7

### Patch Changes

- 60666a9: Send an `X-SDK-Version` header on every KMS request so ZeroDev can see which SDK package and version each project runs. Apps using the UI kit report `@zerodev/wallet-react-ui@<version>`, React apps `@zerodev/wallet-react@<version>`, and core-only apps `@zerodev/wallet-core@<version>`. Requests sent directly to Turnkey don't carry it.

## 0.0.6

### Patch Changes

- 15716b2: Fix concurrent session refreshes across browser tabs. Every open tab refreshed at the same instant and sent its own stamp login, which Turnkey fails for one sub-org. Refresh now takes a cross-tab Web Lock and adopts a session another tab already refreshed. Writes of the shared key vault and session are serialized across tabs, while passkey prompts and OAuth popups stay outside the lock. The React provider clears local state if another tab signed in to a different account.

## 0.0.5

### Patch Changes

- 82781ea: getUserWallet now reads the wallet from the /wallets endpoint. On an expired session it rejects with a 401 RestRequestError (a clear re-authenticate signal) instead of resolving a placeholder/malformed address from the deprecated /user-wallet route. No change to the function signature or return type.

## 0.0.4

### Patch Changes

- 2757a61: Harden signer and session state transitions across authentication, refresh,
  signing, logout, and crash recovery. This also preserves EIP-7702 `yParity`,
  purges staged bearer tokens on logout, and adds an explicit
  `logout({ force: true })` recovery path for irrecoverable remote teardown
  failures.

  Custom API-key stampers must now support pending-key preparation, pending
  signing/stamping, explicit commit, and discard so the SDK can keep the active
  key unchanged until the backend accepts its replacement.

## 0.0.3

### Patch Changes

- 8769b2c: fix: register passkeys as discoverable (resident) credentials so passkey login can find them. register() now sets authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' }, matching the username-less login flow (empty allowCredentials).

## 0.0.2

### Patch Changes

- c8dceeb: fix: require a valid, non-zero owner when building the account. The wallet address is now validated before use — `getToken` throws on a missing session token, `toViemAccount` refuses a missing/malformed/zero address, and account derivation re-checks the owner.

## 0.0.1

Initial public release.

- Framework-agnostic core for ZeroDev smart embedded wallets.
- Authentication: passkey (WebAuthn), email OTP, magic link, and Google OAuth, backed by Turnkey secure-enclave key management.
- Encrypted OTP flow (HPKE-sealed OTP + client key) and client-side verification of the Google OAuth login URL.
- Session management with automatic refresh and pluggable storage.
- Wallet key export (seed phrase / private key) through a secure iframe.
- Defaults to production endpoints (`kms.zerodev.app`) and the production parent organization.

## 0.0.1-alpha.24

### Patch Changes

- Adapt to doorway-kms backend auth changes:
  - getAuthenticators and getUserWallet now use GET with an X-Timestamp + stamp header (new `timestamp` stamp position) to match StampCheckUser
  - OTP code length and the magic-link URL template are now configured per-project on the backend; drop the client-supplied `otpCodeCustomization` /
    `emailCustomization`, the magic-link `redirectURL`, and wallet-react-ui's `magicLinkBaseUrl`

## 0.0.1-alpha.23

### Patch Changes

- fix: sign stamp-login against the parent org so it works with the sub-org-less backend

## 0.0.1-alpha.22

### Patch Changes

- feat: support passkey-less wallet setup and adjust connector types per platform

## 0.0.1-alpha.21

### Patch Changes

- feat: Add React Native modules and platform-specific exports

## 0.0.1-alpha.20

### Patch Changes

- feat: send PoP signature on OAuth completion

## 0.0.1-alpha.19

### Patch Changes

- fix(react): switch OAuth flow to fetch + verify the Google login URL client-side (audit finding TOB-KMS-1).

  The SDK now calls `GET /oauth/google/login-url` to fetch the Google OAuth authorization URL, verifies the URL host is `accounts.google.com` and that its `nonce` query parameter equals `sha256(utf8_bytes_of(pub_key_hex))`, and only then opens the popup. A malicious or compromised backend can no longer substitute its own session pubkey at the Turnkey OIDC step.

  Requires backend on `afilios/dpl-477-implement-login-url-endpoint` or later. No public API change to `authenticateOAuth` / `useAuthenticateOAuth`. Removed exports: `buildBackendOAuthUrl`. Added exports: `fetchGoogleLoginUrl`, `verifyGoogleLoginUrl`, `generateOAuthNonce` (encoding fixed to match backend).

## 0.0.1-alpha.18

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

## 0.0.1-alpha.17

### Patch Changes

- fix: update authenticator types to camelCase

## 0.0.1-alpha.16

### Patch Changes

- feat: support get-authenticators and remove get-email api

## 0.0.1-alpha.15

### Patch Changes

- feat: switch signing to validated backend endpoints

## 0.0.1-alpha.14

### Patch Changes

- feat: replace cookie-based OAuth with server-side session ID

## 0.0.1-alpha.13

### Patch Changes

- Add optional `otpCodeCustomization` parameter to OTP and magic link send flows for configuring code length (6-9) and alphanumeric mode

## 0.0.1-alpha.12

### Patch Changes

- feat: expose applySettings on iframe stamper and accept iframeStyles in export actions

## 0.0.1-alpha.11

### Patch Changes

- fix: resolve session token dynamically so signing survives session refresh

## 0.0.1-alpha.10

### Patch Changes

- feat: Added new getAuthProxyConfigId action that fetches the auth proxy config ID from GET /server-info/auth-proxy-id and updated DEFAULT_ORGANIZATION_ID and KMS_SERVER_URL to staging environment

## 0.0.1-alpha.9

### Patch Changes

- fix: use session.token for getUserEmail auth headers

## 0.0.1-alpha.8

### Patch Changes

- fix: get user email stamp position

## 0.0.1-alpha.7

### Patch Changes

- Add OTP authentication via Turnkey Auth Proxy
- Add OAuth backend PKCE flow
- Add getUserEmail method and React hook
- Fix passkey login endpoint
- Fix signature verification with JSON canonicalization
- Rename turnkeySession to session in OAuth response

## 0.0.1-alpha.6

### Patch Changes

- feat: Added private key export feature

## 0.0.1-alpha.5

### Patch Changes

- feat: audit fixes

## 0.0.1-alpha.4

### Patch Changes

- feat: @zerodev/wallet-react initial release

## 0.0.1-alpha.3

### Patch Changes

- Package renamed from @zerodev/signer-core to @zerodev/wallet-core and likewise changes in utils

## 0.0.1-alpha.2

### Patch Changes

- feat: added export wallet util

## 0.0.1-alpha.1

### Patch Changes

- feat: added otp with email magic link support and removed legacy email magic link (iframe) auth option

## 0.0.1-alpha.0

### Patch Changes

- feat: initial alpha release
