# ZeroDev Wallet SDK

[![CI](https://github.com/zerodevapp/zerodev-wallet-sdk/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/zerodevapp/zerodev-wallet-sdk/actions/workflows/ci.yml)
[![codecov](https://codecov.io/gh/zerodevapp/zerodev-wallet-sdk/branch/main/graph/badge.svg)](https://codecov.io/gh/zerodevapp/zerodev-wallet-sdk)

TypeScript SDK for non-custodial wallet signing with EIP-7702 gasless transactions.

## Quick Start

```bash
npm install @zerodev/wallet-react @zerodev/wallet-core wagmi viem
# or
yarn add @zerodev/wallet-react @zerodev/wallet-core wagmi viem
# or
pnpm add @zerodev/wallet-react @zerodev/wallet-core wagmi viem
```

```typescript
import { createConfig, http } from 'wagmi'
import { sepolia } from 'wagmi/chains'
import { zeroDevWallet, useRegisterPasskey, OAUTH_PROVIDERS } from '@zerodev/wallet-react'

// 1. Configure Wagmi
const config = createConfig({
  chains: [sepolia],
  connectors: [
    zeroDevWallet({
      projectId: 'your-project-id',
      chains: [sepolia],
    })
  ],
  transports: {
    [sepolia.id]: http('your-rpc-url'),
  },
})

// 2. Authenticate
function LoginPage() {
  const registerPasskey = useRegisterPasskey()
  const authenticateOAuth = useAuthenticateOAuth()

  return (
    <>
      <button onClick={() => registerPasskey.mutate()}>
        Register with Passkey
      </button>
      <button onClick={() => authenticateOAuth.mutate({ provider: OAUTH_PROVIDERS.GOOGLE })}>
        Login with Google
      </button>
    </>
  )
}

// 3. Use standard Wagmi hooks
function Dashboard() {
  const { address } = useConnection()
  const { sendTransaction } = useSendTransaction()
  const { disconnect } = useDisconnect()

  return (
    <>
      <p>Address: {address}</p>
      <button onClick={() => sendTransaction({ to: '0x...', value: parseEther('0.01') })}>
        {/* Gasless if configured on dashboard (UserOp under the hood) */}
        Send Transaction
      </button>
      <button onClick={() => disconnect()}>Logout</button>
    </>
  )
}
```

See [React package README](./packages/react/README.md) for full documentation.

For framework-agnostic usage, see [@zerodev/wallet-core](./packages/core/README.md).

If you'd rather not build your own auth and signing UI, use
[@zerodev/wallet-react-ui](./packages/wallet-react-ui/README.md) — drop-in
React components (`<ConnectWallet />`, `<SignatureRequest />`) built on top of
this SDK.

To let users fund a wallet from any chain / any token, mount
[@zerodev/smart-routing-address-react-ui](./packages/smart-routing-address-react-ui/README.md) —
a `<SmartRoutingAddress />` widget that generates a single deposit address
and routes across chains via Across / Relay.

## React Native

The SDK runs in React Native (Expo) too. The connector setup is the same, but
the key-storage and session-storage adapters that the web build defaults must
be supplied explicitly via the native subpaths. `passkeyStamper` is optional —
omit it (and `@turnkey/react-native-passkey-stamper` from your dependencies) if
your app doesn't use passkey auth.

```bash
npm install @zerodev/wallet-react @zerodev/wallet-core wagmi viem \
  expo-secure-store \
  @turnkey/api-key-stamper @turnkey/crypto \
  @react-native-async-storage/async-storage \
  react-native-get-random-values uuid
# Add @turnkey/react-native-passkey-stamper only if you want passkey auth.
# or
yarn add @zerodev/wallet-react @zerodev/wallet-core wagmi viem \
  expo-secure-store \
  @turnkey/api-key-stamper @turnkey/crypto \
  @react-native-async-storage/async-storage \
  react-native-get-random-values uuid
# or
pnpm add @zerodev/wallet-react @zerodev/wallet-core wagmi viem \
  expo-secure-store \
  @turnkey/api-key-stamper @turnkey/crypto \
  @react-native-async-storage/async-storage \
  react-native-get-random-values uuid
```

```typescript
import { zeroDevWallet } from '@zerodev/wallet-react'
import { createSecureStoreStamper } from '@zerodev/wallet-core/react-native/stampers/secure-store'
import { createReactNativePasskeyStamper } from '@zerodev/wallet-core/react-native/stampers/passkey'
import { asyncStorageAdapter } from '@zerodev/wallet-core/react-native/storage/async-storage'

const RP_ID = 'your-app.example.com'

zeroDevWallet({
  projectId: 'your-project-id',
  chains: [sepolia],
  rpId: RP_ID,
  apiKeyStamper: createSecureStoreStamper(),
  passkeyStamper: createReactNativePasskeyStamper({ rpId: RP_ID }), // optional
  sessionStorage: asyncStorageAdapter,
})
```
See the
[React package README](./packages/react/README.md#react-native) for the full
setup, and [`apps/expo-example`](./apps/expo-example) for a complete reference
app.

## Authentication Methods

### Passkey (WebAuthn)

Hardware-backed authentication using biometrics or security keys.

```typescript
const registerPasskey = useRegisterPasskey()
const loginPasskey = useLoginPasskey()

// Register new passkey
registerPasskey.mutate()

// Login with existing passkey
loginPasskey.mutate()
```

### OAuth (Google, X)

Social login with Google or X. The backend handles PKCE and token exchange — no client-side OAuth library needed.

```typescript
const authenticateOAuth = useAuthenticateOAuth()

// Opens popup, SDK handles everything automatically
authenticateOAuth.mutate({ provider: OAUTH_PROVIDERS.GOOGLE })
```

For X, pass `OAUTH_PROVIDERS.X`. The project needs its own X app, verified in the ZeroDev dashboard.

### Email Magic Link

Passwordless authentication via email link.

```typescript
const sendMagicLink = useSendMagicLink()
const verifyMagicLink = useVerifyMagicLink()

// Send magic link
const { otpId } = await sendMagicLink.mutateAsync({
  email: 'user@example.com',
  redirectURL: 'https://yourapp.com/verify',
})

// With custom OTP code settings
const { otpId } = await sendMagicLink.mutateAsync({
  email: 'user@example.com',
  redirectURL: 'https://yourapp.com/verify',
  otpCodeCustomization: { length: 8, alphanumeric: false },
})

// Verify (on /verify page, extract code from URL)
const code = new URLSearchParams(window.location.search).get('code')
await verifyMagicLink.mutateAsync({ otpId, code })
```

### Email OTP

One-time password sent to email.

```typescript
const sendOTP = useSendOTP()
const verifyOTP = useVerifyOTP()

// Send OTP code
const { otpId } = await sendOTP.mutateAsync({
  email: 'user@example.com'
})

// With custom OTP code settings
const { otpId } = await sendOTP.mutateAsync({
  email: 'user@example.com',
  otpCodeCustomization: { length: 8, alphanumeric: false },
})

// Verify OTP code
await verifyOTP.mutateAsync({
  code: '12345678',
  otpId,
})
```

### OTP Code Customization

Both `sendOTP` and `sendMagicLink` accept an optional `otpCodeCustomization` parameter to configure the generated code:

| Field | Type | Description |
|---|---|---|
| `length` | `6 \| 7 \| 8 \| 9` | Code length (default: 6) |
| `alphanumeric` | `boolean` | Use alphanumeric characters instead of digits only (default: false) |

```typescript
otpCodeCustomization: {
  length: 8,        // 8-digit code
  alphanumeric: false, // numeric only
}
```

## Send Transaction

Transactions are sent as UserOperations under the hood (EIP-7702). Gasless if a paymaster is configured on the [ZeroDev dashboard](https://dashboard.zerodev.app).

```typescript
import { useSendTransaction } from 'wagmi'
import { parseEther } from 'viem'

const { sendTransaction } = useSendTransaction()

// Gasless if configured on dashboard (UserOp under the hood)
sendTransaction({
  to: '0x...',
  value: parseEther('0.01'),
})
```

## Export Wallet

Export your wallet's seed phrase for backup or import into other wallets.

```typescript
import { useExportWallet } from '@zerodev/wallet-react'

function ExportButton() {
  const exportWallet = useExportWallet()

  return (
    <>
      <div id="export-container" />
      <button
        onClick={() => exportWallet.mutate({ iframeContainerId: 'export-container' })}
        disabled={exportWallet.isPending}
      >
        Export Seed Phrase
      </button>
    </>
  )
}
```

## Export Private Key

Export your wallet account's private key for backup or import into other wallets.

```typescript
import { useExportPrivateKey } from '@zerodev/wallet-react'

function ExportButton() {
  const exportPrivateKey = useExportPrivateKey()

  return (
    <>
      <div id="export-container" />
      <button
        onClick={() => exportPrivateKey.mutate({ iframeContainerId: 'export-container' })}
        disabled={exportPrivateKey.isPending}
      >
        Export Private Key
      </button>
    </>
  )
}
```

## Development

### Setup

Use the Node version in `.nvmrc` (`fnm use` or `nvm use`); `pnpm install`
refuses any Node outside `engines.node`.

```bash
# Clone repository
git clone git@github.com:zerodevapp/zerodev-wallet-sdk.git
cd zerodev-wallet-sdk

# Select Node
fnm use   # or: nvm use

# Install dependencies
pnpm install

# Build
pnpm build
```

### Contributing & releases

See [CONTRIBUTING.md](./CONTRIBUTING.md) for the changesets-based release flow
(add a changeset → merge → merge the auto-generated "Version Packages" PR to
publish).

### Project Structure

```
zerodev-wallet-sdk/
├── packages/
│   ├── core/              # Framework-agnostic core SDK
│   │   ├── src/
│   │   │   ├── actions/   # API actions (auth, wallet, signing)
│   │   │   ├── client/    # HTTP client & transport
│   │   │   ├── stampers/  # Key management (iframe, indexedDB, webauthn)
│   │   │   ├── storage/   # Session storage
│   │   │   ├── core/      # Core SDK (createZeroDevWalletCore)
│   │   │   ├── web/       # Web entry (createZeroDevWallet defaults)
│   │   │   ├── native/    # React Native stampers, storage & wallet wrapper
│   │   │   └── types/     # TypeScript types
│   │   └── dist/          # Compiled output
│   ├── react/             # React hooks & Wagmi connector
│   │   ├── src/
│   │   │   ├── hooks/     # React hooks (useRegisterPasskey, etc.)
│   │   │   ├── actions.ts # Action functions
│   │   │   ├── core/      # Platform-agnostic connector body
│   │   │   ├── web/       # Web connector entry
│   │   │   ├── native/    # React Native connector, OAuth & export WebView
│   │   │   └── provider.ts  # EIP-1193 provider
│   │   └── dist/          # Compiled output
│   ├── wallet-react-ui/         # Drop-in React UI components
│   │   ├── src/
│   │   │   ├── auth/      # <ConnectWallet /> + auth pages and hooks
│   │   │   ├── signing/   # <SignatureRequest /> + signing hooks
│   │   │   ├── shared/    # Shared components and utilities
│   │   │   └── connector.ts # Enhanced wagmi connector (zeroDevWallet)
│   │   └── dist/          # Compiled output
│   └── smart-routing-address-react-ui/  # Drop-in funding widget
│       ├── src/
│       │   ├── context/   # SmartRoutingAddressProvider
│       │   ├── pages/     # <SmartRoutingAddress /> screens
│       │   ├── components/ # QR sheet, deposit rows, fee breakdown, etc.
│       │   └── hooks/     # useDepositStatus, useSmartRoutingAddress
│       └── dist/          # Compiled output
└── README.md
```

## License

MIT

## Links

- **Website:** [zerodev.app](https://zerodev.app)
- **Documentation:** [docs.zerodev.app](https://docs.zerodev.app)
- **Demo:** [Live Demo](https://zerodev-signer-demo.vercel.app/) | [Source](./apps/zerodev-signer-demo)

## Packages

- **[@zerodev/wallet-react-ui](./packages/wallet-react-ui)** — Drop-in React UI components (`<ConnectWallet />`, `<SignatureRequest />`) and enhanced wagmi connector
- **[@zerodev/smart-routing-address-react-ui](./packages/smart-routing-address-react-ui)** — Drop-in funding widget (`<SmartRoutingAddress />`) that generates a single deposit address routing any supported token/chain to a chosen destination
- **[@zerodev/wallet-react](./packages/react)** — React hooks and Wagmi connector (recommended for React apps)
- **[@zerodev/wallet-core](./packages/core)** — Core SDK (framework-agnostic)
