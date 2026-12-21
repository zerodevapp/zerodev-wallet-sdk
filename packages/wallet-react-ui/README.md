# @zerodev/wallet-react-ui

React wallet UI kit for ZeroDev — a drop-in **authentication** flow built on top
of a standard [wagmi](https://wagmi.sh) setup, plus an enhanced wagmi connector
that drives it.

Mount one component, get a full embedded-wallet sign-in experience: a multi-step
screen for passkey / email / Google. UI styling comes from
[`@zerodev/react-ui`](../react-ui/README.md).

## Installation

```bash
pnpm add @zerodev/wallet-react-ui \
  @zerodev/wallet-core @zerodev/wallet-react \
  wagmi viem @wagmi/core @tanstack/react-query zustand
```

> `@zerodev/wallet-core`, `@zerodev/wallet-react`, `wagmi`, `viem`,
> `@wagmi/core`, `@tanstack/react-query`, and `zustand` are **peer
> dependencies** — install them alongside this package.

## Setup

### 1. Add the connector to your wagmi config

```tsx
import { zeroDevWallet } from '@zerodev/wallet-react-ui'
import { createConfig, http } from 'wagmi'
import { sepolia } from 'wagmi/chains'

export const config = createConfig({
  chains: [sepolia],
  connectors: [
    zeroDevWallet({
      projectId: 'your-project-id', // from https://dashboard.zerodev.app
      chains: [sepolia],
    }),
  ],
  transports: { [sepolia.id]: http() },
})
```

To let users pair mobile wallets over WalletConnect, also add the kit's
preconfigured connector (one WalletConnect connector per app — the kit drives
it, so don't run a separate WalletConnect UI of your own alongside it):

```tsx
import { zeroDevWallet, zeroDevWalletConnect } from '@zerodev/wallet-react-ui'

connectors: [
  zeroDevWallet({ ... }),
  zeroDevWalletConnect({ projectId: 'your-reown-project-id' }), // https://dashboard.reown.com
],
```

It wraps wagmi's `walletConnect` connector with `showQrModal: false` baked in
— required so WalletConnect's own modal never pops over the kit's UI — and
forwards any other WalletConnect parameters (e.g. `metadata`). The kit only
pairs through connectors created by this factory; a raw `walletConnect()`
connector in your config is ignored.

### 2. Import the stylesheet once at app entry

```tsx
import '@zerodev/wallet-react-ui/styles.css'
```

### 3. Wrap your app in the wagmi + React Query providers

```tsx
import { WagmiProvider } from 'wagmi'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { config } from './wagmi-config'

const queryClient = new QueryClient()

function Root() {
  return (
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </WagmiProvider>
  )
}
```

## Usage

Mount `<ConnectWallet />` to render the active sign-in screen. Connecting via the
`zeroDevWallet` connector is what opens the auth flow.

```tsx
import { ConnectWallet } from '@zerodev/wallet-react-ui'
import { useAccount, useConnect } from 'wagmi'

function App() {
  const { status } = useAccount()
  const { connect, connectors } = useConnect()

  if (status !== 'connected') {
    return (
      <>
        <button onClick={() => connect({ connector: connectors[0] })}>
          Connect
        </button>
        <ConnectWallet />
      </>
    )
  }

  return <YourApp />
}
```

### Customizing the sign-up page

Bare `<ConnectWallet />` renders the canonical sign-up page (passkey → Google →
email). Which methods appear — and how — is decided by composition, not
config.

Keep the default page and set its options:

```tsx
<ConnectWallet
  logo={<YourLogo />}
  renderSignUp={() => (
    <SignUp.Default
      emailAuthMethod="otp" // 'magicLink' (default) | 'otp'
      termsAndConditionsUrl="https://example.com/terms"
      privacyPolicyUrl="https://example.com/privacy"
    />
  )}
/>
```

Or compose the page yourself from the `SignUp.*` units:

```tsx
import { ConnectWallet, SignUp } from '@zerodev/wallet-react-ui'

<ConnectWallet
  renderSignUp={() => (
    <SignUp emailAuthMethod="otp" termsAndConditionsUrl="https://example.com/terms">
      <SignUp.Google />
      <SignUp.Divider />
      <SignUp.Email />
    </SignUp>
  )}
/>
```

- `<SignUp>` (the root) owns the shared page state and the consent gate: when
  either terms URL is set, a checkbox appears and every method is blocked
  until the user agrees. `emailAuthMethod` picks the email verification flow.
- Units: `SignUp.Passkey`, `SignUp.Google`, `SignUp.Email`, `SignUp.Wallet`,
  `SignUp.WalletConnect`, `SignUp.InstalledWallets`, `SignUp.MoreWallets`,
  `SignUp.Divider`. Order and presence are yours; while one method is in
  flight, the others disable themselves. While the embedded wallet is signed
  in, `Passkey`, `Google` and `Email` render nothing: they would start a
  second login over the live session, and an installed wallet that is
  already connected reads as CONNECTED and cannot be connected again. A
  `Divider` hides itself when nothing
  renders above or below it, or when it directly follows another divider, so
  a composition keeps reading right whichever units are present.
- `SignUp.Wallet` pins one external wallet as its own row. `walletId` is the
  `WalletId` union (e.g. `'metamask'`, `'coinbase'`, `'rabby'`); the row
  connects the wallet when a live connector claims it (browser extension or a
  configured SDK connector) and is a link to the vendor's download page
  otherwise. With WalletConnect configured, the row instead opens the pairing
  sheet — phone pairing on one tab, the browser connect/download on the other.
  `namespaces={['eip155', 'solana']}` offers the wallet's Solana side too: a
  wallet installed for both (MetaMask, Phantom) asks which chain to connect,
  and one installed for Solana only connects that side directly.
- `SignUp.InstalledWallets` auto-discovers installed wallets: one row with an
  INSTALLED badge per announced (EIP-6963) browser extension, and nothing when
  none are installed. With WalletConnect configured, rows of known wallets
  open the pairing sheet; unknown extensions still connect directly. Wallets pinned via `SignUp.Wallet` are excluded
  automatically; `excludeWalletIds` hides further wallets by guide id or rdns,
  and `maxWallets` caps the list (default 4, known wallets ranked first).
- `SignUp.WalletConnect` renders a "WalletConnect" row that opens a pairing
  sheet: a QR code any mobile wallet can scan, plus a copy-link fallback. The
  pairing preloads when the sign-up page mounts so the QR is ready on open;
  when it expires, WalletConnect's own error shows in the sheet with a
  one-tap Try again. On phones, tapping a known wallet's row deep-links
  straight into its app; the sheet opens behind it as the fallback. The row renders nothing unless a `zeroDevWalletConnect`
  connector is in your wagmi config.
- `SignUp.MoreWallets` renders a row that opens an overlay sheet with the full
  wallet grid — every known wallet plus any other live connector; installed
  ones connect, the rest link to the vendor's download page. With
  WalletConnect configured, known wallets' tiles open the pairing sheet
  instead.
- `SignUp.Default` is the canonical composition; it accepts the same props as
  the root and forwards them.
- Auth success/failure surfaces through wagmi — await `connect`, or watch
  `useAccount()`. With Solana wallets offered too, watch
  `useZeroDevWalletKit().isConnected` instead: a Solana sign-in never flips
  `useAccount()`.

### Theming

The card reads its theme from two attributes on `<html>` (or any ancestor)
and the `--zd-*` custom properties; there is no prop.

```html
<html data-zd-mode="dark" data-zd-brand="plain">
```

```css
:root { --zd-text-brand-primary: #7c5cff; }
```

See [`@zerodev/react-ui`](../react-ui/README.md#theming) for the modes,
brands, how to follow the host app's dark mode, and the token names.

### Content Security Policy

The kit's own images are bundled files and `data:` URIs, so the baseline is:

```
img-src 'self' data:
```

`<TxHistory />` adds two kinds of request from the user's browser:

| Request | Directive | Hosts |
| --- | --- | --- |
| Transaction history | `connect-src` | `https://data-api.zerodev.app`, or the origin you pass as `dataApi.baseUrl` |
| Token, NFT and chain images | `img-src` | Third-party, not a fixed list |

The image URLs come from the Data API's upstream provider. Token and chain
icons currently load from `cdn.zerion.io` and `chain-icons.s3.amazonaws.com`.
NFT previews load from wherever the NFT is hosted. To show every image:

```
img-src 'self' data: https:
```

With a narrower `img-src` the widget still works. An asset whose image is
blocked shows its symbol, and a chain whose icon is blocked shows its name
alone.

Because the browser requests the images directly, those hosts receive the
user's IP address and can see which token and NFT images were requested.

## Solana external wallets

The kit connects external Solana wallets beside the EVM side: installed
wallets through the Wallet Standard (Phantom, Solflare, Backpack, MetaMask),
and a wallet on another device over a WalletConnect `solana` session. The kit
signs nothing on the Solana side; requests are relayed to the wallet's own
features, so the wallet shows its prompt.

```tsx
// wagmi config: the Solana session door needs `solana: true`
zeroDevWalletConnect({ projectId, solana: true })

// optional: register the Solana adapter yourself to declare the clusters the
// app runs on and the one signing targets by default. Omitted, it is
// registered with mainnet and devnet, mainnet current.
import { solanaAdapter, solanaDevnet, solanaMainnet } from '@zerodev/wallet-react-ui'
zeroDevWallet({
  projectId,
  chains,
  adapters: [
    solanaAdapter({ networks: [solanaMainnet, solanaDevnet], defaultChain: 'solana:devnet' }),
  ],
})

// sign-up units
<SignUp>
  <SignUp.Wallet walletId="metamask" namespaces={['eip155', 'solana']} />
  <SignUp.InstalledWallets namespaces={['eip155', 'solana']} />
  <SignUp.SolanaWalletConnect />
</SignUp>
```

Read and drive both sides through one hook. Every namespace is an adapter
with the same core members and its own implementation behind them; the
Solana adapter also signs:

```tsx
import { useZeroDevWalletKit } from '@zerodev/wallet-react-ui'

const kit = useZeroDevWalletKit()            // both sides, side by side
kit.isConnected                              // either side is connected
kit.isReconnecting                           // hold a "signed out" redirect while true
kit.eip155.address / kit.solana.address
await kit.disconnect({ namespace: 'eip155' }) // EVM only; Solana stays
await kit.disconnect()                       // both

const solana = useZeroDevWalletKit({ namespace: 'solana' })  // one adapter
await solana.connect({ wallet: solana.wallets[0] })          // prompt one wallet
await solana.connect()                        // open the sign-up sheet instead

await solana.signMessage(bytes)               // signing, relayed to the wallet: signMessage,
await solana.signAllTransactions(txs)         // signTransaction, signAllTransactions,
                                              // signAndSendTransaction; bytes in and out
solana.features                               // what the wallet and account declare, for gating UI
solana.connection?.wallet                     // the Wallet Standard wallet and account behind them
solana.chain / solana.networks                // the app's cluster, and the declared ones
solana.switchChain('solana:devnet')           // app-side; signing calls follow it
```

- `connect()` without a wallet opens the sign-up flow, so `<ConnectWallet />`
  must be rendered. The promise resolves once that namespace connects and
  rejects with `AuthFlowDismissedError` (an `isCancellationError`) when the
  user closes the sheet.
- One multichain wallet can serve both sides. `disconnect({ namespace: 'eip155' })`
  keeps Solana connected through it, and disconnecting Solana ends that
  wallet's unused EVM side so a reload does not log the user back in.
- The signing members relay to the wallet's own Wallet Standard features, so
  the wallet shows its prompt; the kit holds no key. Every member is always a
  function: one the connected wallet cannot serve rejects with
  `SolanaFeatureUnsupportedError` (`reason`: `disconnected`, `wallet`, or
  `account`, since a hardware account may sign less than its wallet), so a
  missing capability is never a silent no-op. `features` lists what the
  wallet and the connected account both declare, for gating UI up front.
  `signAllTransactions` is one prompt where the wallet supports it, over
  WalletConnect included. `connection` carries the wallet, account, public key
  and chains for anything else, such as a `@solana/kit` signer or a library
  that takes a Wallet Standard wallet.
- The kit is composed from registered chain adapters: `kit.eip155` is wagmi,
  and every other adapter on `zeroDevWallet({ adapters })` contributes a
  slice to the kit store and an adapter to the hook. Solana is registered by
  default; `adapters: []` gives an EVM-only kit, where `kit.solana` is
  `undefined` and `useZeroDevWalletKit({ namespace: 'solana' })` throws.
  The Solana sign-up units need the Solana adapter registered; the default
  page works without it. A new namespace is a `KitAdapterPlugin` built with
  `createAdapterPlugin` from a `KitAdapterDefinition`, with the three maps
  augmented for its types through the package module
  (`declare module '@zerodev/wallet-react-ui' { interface KitWalletMap …
  KitNamespaceMembersMap … KitAdapterSlices … }`); the test suite carries an
  example (`kit/exampleAdapter.test.tsx`).
- Reads go over the current network's `rpcUrl`, which the presets fill
  with a public endpoint that answers browsers: PublicNode for mainnet
  (the Foundation's `api.mainnet-beta.solana.com` refuses app traffic) and
  the Foundation's devnet and testnet endpoints. They rate-limit: fine for
  development, set your own for production
  (`solanaAdapter({ networks: [{ ...solanaMainnet, rpcUrl }] })`), the way
  `transports` do for EVM. `useSolanaBalance()` and
  `useSolanaTokenBalances()` read the connected account's SOL and token
  balances (or any `address`) through TanStack Query, keyed on the endpoint
  so a `switchChain` refetches; polling is off by default. `useSolanaRpc()`
  gives the endpoint and a minimal JSON-RPC `request`; for a full client,
  hand its `url` to `@solana/kit` or web3.js. The kit ships no client
  library and no token metadata: bring a token list for symbols and logos.
- `chain` is the app's cluster, the default for every signing call, and
  `switchChain` moves it within the declared `networks`, as AppKit's active
  network does: the wallet itself is not switched (the Wallet Standard has no
  call for that), and a connected account that does not list the chain makes
  the default calls reject before the wallet is asked (`connection.chains`
  says up front which chains the account serves). It is not persisted; a
  host with a saved preference calls `switchChain` on mount. The WalletConnect
  proposal lists the declared networks, so a wallet on another device approves
  exactly those (`solanaMainnet`, `solanaDevnet`, `solanaTestnet` are exported;
  spread one to set its `rpcUrl` for your own client).
- `isReconnecting` is true on the server and the first client render while a
  saved session may still restore, like wagmi's `reconnecting` under
  `ssr: true`; `reconnectOnMount: false` opts a component out of restoring.
- `eip155.status` is wagmi's, except that the WalletConnect pairing the
  sign-up sheet preloads (so a QR is ready) does not count once the sheet is
  closed: wagmi keeps that connect `connecting` until the proposal expires,
  the kit reads it as `disconnected`. A connect that is open beside it still
  reads `connecting`: one the kit started (its own `connect`, the kit
  connector's, a sign-up wallet row's) for as long as it runs, and one the
  host started on wagmi directly until wagmi's status moves on.
- `useWalletInfo('solana')` names the connected Solana wallet with its
  `source`: `wallet-standard` for an installed wallet, `walletconnect` for a
  session.

## API

| Export | Description |
| --- | --- |
| `zeroDevWallet` | wagmi connector with kit-specific auth extensions. `adapters` registers the chain adapters the kit composes from; `[solanaAdapter()]` by default, `solanaAdapter({ networks, defaultChain })` to declare the Solana clusters the app runs on. |
| `zeroDevWalletConnect` | WalletConnect connector preconfigured for the kit (`showQrModal: false`). |
| `<ConnectWallet />` | Renders the current auth step (sign-in, OTP, verifying, etc.). Props: `logo`, `renderSignUp`, `size`, `onClose`. |
| `<SignUp />` | Compound sign-up page: `SignUp.Default` plus the composable units (`Passkey`, `Google`, `Email`, `Wallet`, `WalletConnect`, `InstalledWallets`, `MoreWallets`, `Divider`). |
| `useAuth` | Read / drive the auth flow state. |
| `useZeroDevWalletKit` | One adapter per namespace (`eip155`, `solana`): status, address, wallet identity, installed wallets, `connect`, `disconnect`; or all adapters plus the cross-namespace `connect` / `disconnect`. The Solana adapter also carries `signMessage`, `signTransaction`, `signAllTransactions`, `signAndSendTransaction` (relayed to the wallet's own features; rejecting with `SolanaFeatureUnsupportedError` where the wallet or account lacks one), `features`, the raw `connection`, and the app's network: `chain`, `networks`, `switchChain`. |
| `useWalletInfo` | Identity of the connected wallet per namespace, call-compatible with AppKit's. |
| `SignUp.SolanaWalletConnect` | Sign-up row for a Solana wallet on another device over WalletConnect. |
| `useSolanaBalance`, `useSolanaTokenBalances` | SOL and token balances of the connected Solana account (or an `address`) on the current cluster, through TanStack Query. |
| `useSolanaRpc` | The current cluster's `rpcUrl` and a minimal JSON-RPC `request`; `null` without the Solana adapter or an `rpcUrl`. |
| `isCancellationError`, `AuthFlowDismissedError` | Tell a user's cancellation (prompt declined, sheet closed) from a failure. |
| `<TxHistory />` | Transaction history for the connected ZeroDev wallet, fetched from the Data API, with a details page per transaction. Props, all optional: `dataApi` (a `TxHistoryDataApi`: `{ environment?, chainIds?, baseUrl? }`, mainnet by default), `onClose`, `size`, `className`. Leave `onClose` out to render the widget inline with no close button. Shows its loading state while the wallet connects or a saved session restores, and asks the user to sign in when no wallet is connected. Works only for the ZeroDev embedded wallet, the address KMS manages for the signed-in user (its Kernel account in 4337 mode): with any other wallet connected it sends no request and says history is not available. A line above the list shows how old the first page is and offers Refresh, which fetches the first page past the Data API cache and spends one lookup from the wallet's monthly budget. The button locks for 10 seconds after a click, and is hidden, with Load more, once the budget is spent or the session has expired. Refresh and Load more wait for each other, since either request would cancel the other. |
| `<TxHistoryView />` | The full screen on its own: list, details step, and top nav for a `HistoryFeed` you supply. `<TxHistory />` is this view over the Data API hook. Props: `feed`, `onClose` (optional, as on `<TxHistory />`), `size`, `className`. |
| `<History />` | The list view on its own. Renders a `HistoryFeed` (`loading`, `disconnected`, `unsupported`, `error`, or `ready` with Load more and Refresh). Props: `feed`, `onSelectEntry`. |
| `<TransactionDetails />` | The details view on its own for one Data API transaction, headed by the same title as its row ("Sent USDC", "Swapped NFT → WETH"). Props: `transaction`. |
| `toTxHistoryEntry` | Maps a Data API transaction history item to a `TxHistoryEntry` row, or `undefined` for an unparsed item without a timestamp. The row describes what came in on a two-sided transaction, shows an allowance as "Unlimited" when it is the max uint and as the bare unit when it is zero, and appends a count to an NFT held in quantity. When the transaction moved two or more different assets on that side, the title names both ("Sent ETH and USDC") or counts them ("Sent 3 assets"), `stack` carries up to two of them for the tile, and the row has no value. |

### Types

`AuthMethod`, `AuthStep`, `EmailAuthMethod`, `HistoryFeed`, `HistoryProps`,
`TransactionDetailsProps`, `TxHistoryEntry`, `TxHistoryProps`, `TxHistoryViewProps`,
`WalletId`,
`ZeroDevKitConnectorParams`.

## Development

```bash
pnpm build       # build the package (dist + types + css)
pnpm dev         # watch mode (types)
pnpm typecheck
pnpm test        # vitest
pnpm storybook   # component catalog
```
