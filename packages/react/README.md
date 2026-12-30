# @zerodev/wallet-react

React hooks and Wagmi connector for ZeroDev Wallet SDK with EIP-7702 gasless transactions.

## Features

- **Wagmi Integration** - Works seamlessly with the Wagmi ecosystem
- **Multiple Auth Methods** - Passkey (WebAuthn), Email OTP, OAuth (Google, X)
- **Gasless Transactions** - All transactions are gasless via EIP-7702
- **Session Management** - Auto-refresh with configurable thresholds
- **Multi-Chain** - Lazy kernel account creation per chain
- **TypeScript** - Full type safety with proper generics
- **React Query** - Built on TanStack Query for optimal UX

## Installation

```bash
npm install @zerodev/wallet-react @zerodev/wallet-core wagmi viem
# or
yarn add @zerodev/wallet-react @zerodev/wallet-core wagmi viem
# or
pnpm add @zerodev/wallet-react @zerodev/wallet-core wagmi viem
```

## Quick Start

### 1. Configure Wagmi

```typescript
import { createConfig, http } from 'wagmi'
import { sepolia } from 'wagmi/chains'
import { zeroDevWallet } from '@zerodev/wallet-react'

const config = createConfig({
  chains: [sepolia],
  connectors: [
    zeroDevWallet({
      projectId: 'YOUR_PROJECT_ID',
      chains: [sepolia],
    })
  ],
  transports: {
    [sepolia.id]: http('YOUR_RPC_URL'),
  },
})
```

### 2. Wrap Your App

```typescript
import { WagmiProvider } from 'wagmi'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const queryClient = new QueryClient()

function App() {
  return (
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>
        <YourApp />
      </QueryClientProvider>
    </WagmiProvider>
  )
}
```

### 3. Authenticate Users

```typescript
import { useRegisterPasskey, useAuthenticateOAuth, OAUTH_PROVIDERS } from '@zerodev/wallet-react'

function LoginPage() {
  const registerPasskey = useRegisterPasskey()
  const authenticateOAuth = useAuthenticateOAuth()

  return (
    <>
      <button
        onClick={() => registerPasskey.mutate()}
        disabled={registerPasskey.isPending}
      >
        {registerPasskey.isPending ? 'Registering...' : 'Register with Passkey'}
      </button>

      <button
        onClick={() => authenticateOAuth.mutate({ provider: OAUTH_PROVIDERS.GOOGLE })}
        disabled={authenticateOAuth.isPending}
      >
        {authenticateOAuth.isPending ? 'Authenticating...' : 'Login with Google'}
      </button>
    </>
  )
}
```

### 4. Use Standard Wagmi Hooks

```typescript
import { useConnection, useSendTransaction, useDisconnect } from 'wagmi'
import { parseEther } from 'viem'

function Dashboard() {
  const { address } = useConnection()
  const { sendTransaction } = useSendTransaction()
  const { disconnect } = useDisconnect()

  return (
    <>
      <p>Address: {address}</p>

      <button onClick={() =>
        sendTransaction({
          to: '0x...',
          value: parseEther('0.01')
        })
      }>
        Send Gasless Transaction
      </button>

      <button onClick={() => disconnect()}>
        Logout
      </button>
    </>
  )
}
```

## Authentication Methods

### Passkey (WebAuthn)

```typescript
const registerPasskey = useRegisterPasskey()
const loginPasskey = useLoginPasskey()

// Register new passkey
await registerPasskey.mutateAsync()

// Login with existing passkey
await loginPasskey.mutateAsync()
```

### OAuth (Google, X)

```typescript
const authenticateOAuth = useAuthenticateOAuth()

// Opens popup, backend handles PKCE and token exchange
// No callback page or OAuth library needed - SDK handles everything
await authenticateOAuth.mutateAsync({
  provider: OAUTH_PROVIDERS.GOOGLE
})
```

For X, pass `OAUTH_PROVIDERS.X`. The project needs its own X app, verified in the ZeroDev dashboard.

### Email Magic Link

```typescript
const sendMagicLink = useSendMagicLink()
const verifyMagicLink = useVerifyMagicLink()

// Send magic link. The link URL template and OTP code format are configured
// per-project on the backend (`wallet.otp_configs`).
const { otpId } = await sendMagicLink.mutateAsync({
  email: 'user@example.com',
})

// Verify (on /verify page, extract code from URL)
const code = new URLSearchParams(window.location.search).get('code')
await verifyMagicLink.mutateAsync({ otpId, code })
```

### Email OTP

```typescript
const sendOTP = useSendOTP()
const verifyOTP = useVerifyOTP()

// Send OTP code
const { otpId } = await sendOTP.mutateAsync({
  email: 'user@example.com'
})

// Verify OTP code
await verifyOTP.mutateAsync({
  code: '12345678',
  otpId,
})
```

## Configuration Options

```typescript
type ZeroDevWalletConnectorParams = {
  projectId: string                    // Required: Your ZeroDev project ID
  organizationId?: string               // Optional: Turnkey organization ID
  proxyBaseUrl?: string                 // Optional: KMS proxy URL
  chains: readonly Chain[]              // Required: Supported chains
  rpId?: string                         // Optional: WebAuthn RP ID
  sessionStorage?: StorageAdapter       // Optional: Custom session storage
  autoRefreshSession?: boolean          // Optional: Auto-refresh (default: true)
  sessionWarningThreshold?: number      // Optional: Refresh threshold in ms (default: 60000)
}
```

## React Native

The connector works in React Native (Expo) with the same Wagmi setup, but the
key-storage and session-storage adapters that the web build defaults have no
browser equivalent — so on native `apiKeyStamper`, `sessionStorage`, and
`rpId` are **required** (TypeScript enforces it). `passkeyStamper` is optional:
omit it (and drop `@turnkey/react-native-passkey-stamper` from your install) if
your app doesn't use passkey auth. Calling `useRegisterPasskey` /
`useLoginPasskey` against a wallet configured without one throws an actionable
error.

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

Import the crypto polyfill once at your app's entry point, before any SDK call:

```typescript
import 'react-native-get-random-values'
```

```typescript
import { zeroDevWallet } from '@zerodev/wallet-react'
import { createSecureStoreStamper } from '@zerodev/wallet-core/react-native/stampers/secure-store'
import { createReactNativePasskeyStamper } from '@zerodev/wallet-core/react-native/stampers/passkey'
import { asyncStorageAdapter } from '@zerodev/wallet-core/react-native/storage/async-storage'
import { createConfig, createStorage, http } from 'wagmi'
import { sepolia } from 'wagmi/chains'

const RP_ID = 'your-app.example.com' // must match your assetlinks/AASA domain

const config = createConfig({
  chains: [sepolia],
  connectors: [
    zeroDevWallet({
      projectId: 'YOUR_PROJECT_ID',
      chains: [sepolia],
      rpId: RP_ID,
      apiKeyStamper: createSecureStoreStamper(),
      passkeyStamper: createReactNativePasskeyStamper({ rpId: RP_ID }), // optional
      sessionStorage: asyncStorageAdapter,
      persistStorage: asyncStorageAdapter, // persists the wagmi connection across restarts
    }),
  ],
  transports: { [sepolia.id]: http() },
  storage: createStorage({ storage: asyncStorageAdapter }),
})
```

### OAuth (deep link)

The web popup flow isn't available on native. Use the Expo deep-link hook,
which wires `expo-web-browser` + `expo-linking` for you — the consumer supplies
only `redirectUri` (your app's deep link):

```bash
npm install expo-web-browser expo-linking
# or
yarn add expo-web-browser expo-linking
# or
pnpm add expo-web-browser expo-linking
```

```typescript
import { useAuthenticateOAuthWithExpoWebBrowser } from '@zerodev/wallet-react/react-native/oauth/with-expo-web-browser'
import { OAUTH_PROVIDERS } from '@zerodev/wallet-react'

const authenticateOAuth = useAuthenticateOAuthWithExpoWebBrowser({
  redirectUri: 'https://your-app.example.com/oauth-callback',
})

authenticateOAuth.mutate({ provider: OAUTH_PROVIDERS.GOOGLE })
```

Using a different OAuth library? Import the generic `useAuthenticateOAuth` from
`@zerodev/wallet-react/react-native` and supply your own `getSessionId` — that
path doesn't pull in `expo-web-browser` / `expo-linking`.

### Export wallet / private key

The iframe-based `useExportWallet` / `useExportPrivateKey` hooks are web-only.
On native, render the `ZeroDevExportWebView` component — it loads Turnkey's
export iframe inside a hardened `react-native-webview`, so the plaintext never
touches the RN bundle. Mount it to start the export; unmount to dismiss:

```bash
npm install react-native-webview uuid
# or
yarn add react-native-webview uuid
# or
pnpm add react-native-webview uuid
```

```typescript
import { ZeroDevExportWebView } from '@zerodev/wallet-react/react-native/export/webview'

<ZeroDevExportWebView
  kind="wallet"            // or "privateKey"
  onReady={() => { /* secret is on screen */ }}
  onError={(message) => { /* fetch / iframe failure */ }}
/>
```

## Advanced Usage

### Custom Callbacks

```typescript
const registerPasskey = useRegisterPasskey({
  mutation: {
    onSuccess: () => {
      console.log('Registration successful!')
      router.push('/dashboard')
    },
    onError: (error) => {
      console.error('Registration failed:', error)
      analytics.track('auth_failed', { method: 'passkey' })
    }
  }
})
```

### Manual Session Refresh

```typescript
const refreshSession = useRefreshSession()

await refreshSession.mutateAsync({})
```

### Export Wallet (Seed Phrase)

```typescript
const exportWallet = useExportWallet()

// Container element must exist: <div id="export-container" />
await exportWallet.mutateAsync({
  iframeContainerId: 'export-container'
})
```

### Export Private Key

```typescript
const exportPrivateKey = useExportPrivateKey()

// Container element must exist: <div id="export-container" />
await exportPrivateKey.mutateAsync({
  iframeContainerId: 'export-container'
})
```

### Get Authenticators

```typescript
const { data: authenticators, isLoading } = useAuthenticators()

// `authenticators` contains all authenticators linked to the current user:
//   { oauths, passkeys, emailContacts, apiKeys }
console.log(authenticators?.oauths)
console.log(authenticators?.passkeys)
console.log(authenticators?.emailContacts)
console.log(authenticators?.apiKeys)
```

## API Reference

### Hooks

All hooks follow the TanStack Query mutation pattern:

- `useRegisterPasskey()` - Register with passkey
- `useLoginPasskey()` - Login with passkey
- `useAuthenticateOAuth()` - OAuth (Google or X popup)
- `useSendMagicLink()` - Send magic link via email
- `useVerifyMagicLink()` - Verify magic link code
- `useSendOTP()` - Send OTP via email
- `useVerifyOTP()` - Verify OTP code
- `useRefreshSession()` - Manually refresh session
- `useExportWallet()` - Export wallet seed phrase
- `useExportPrivateKey()` - Export wallet private key
- `useAuthenticators()` - Fetch all authenticators (oauths, passkeys, emailContacts, apiKeys) for the user

### Connector

- `zeroDevWallet(params)` - Wagmi connector factory

### Constants

- `OAUTH_PROVIDERS.GOOGLE` - Google OAuth provider constant
- `OAUTH_PROVIDERS.X` - X OAuth provider constant

### Login URL checks

The OAuth hooks run these before opening the login page. Call them yourself only if you fetch the login URL with `getOAuthLoginUrl`.

- `verifyOAuthLoginUrl(provider, loginUrl, publicKey)` - Runs the check for the given provider
- `verifyGoogleLoginUrl(loginUrl, publicKey)` - Requires `https`, Google's host and the session key's nonce
- `verifyXLoginUrl(loginUrl, publicKey)` - Requires `https`, X's authorize page and the session key's nonce

Google copies the nonce into its ID token, which ties the login to the session key. X ignores the nonce, so an X login relies on the ZeroDev backend for that.

### Types

- `OAuthProvider` - OAuth provider type
- `ZeroDevWalletConnectorParams` - Connector parameters
- `ZeroDevWalletState` - Store state type
- `ZeroDevProvider` - EIP-1193 provider type

## License

MIT
