# @zerodev/wallet-react-ui

## 0.3.1

### Patch Changes

- b788ddf: `useZeroDevWalletKit().eip155.status` no longer reads `connecting` for minutes after the sign-up sheet closes without an EVM connection. The sheet preloads a WalletConnect pairing so a QR is ready, and wagmi reports that pending connect as `connecting` until a scan or the proposal's expiry; a host that connected a Solana wallet only, or just closed the sheet, read the EVM side as connecting all that while. With the sheet closed and no other connect open, a pending preload now reads as `disconnected`. A connect open beside it still reads `connecting`: one the kit started (its own, the kit connector's with the sign-up flow it opens, a sign-up wallet row's) for as long as it runs, and one the host started on wagmi directly until wagmi's status moves on.
- 6accc61: A multichain wallet's two registrations, the EIP-6963 connector and the Wallet Standard wallet, are paired by name or by the wallet guide's `solanaName`, the name a wallet registers under on Solana when it differs from its EIP-6963 one. Trust Wallet, which announces as "Trust Wallet" and registers as "Trust", was listed as two wallets and, on Disconnect (EVM), was asked to revoke the site, which ended its Solana session too; it now reads as one row and its EVM side is detached without a revoke. Only an EIP-6963 connector pairs with a Solana wallet: a WalletConnect or SDK session named like one keeps its own disconnect.
- e106beb: The passkey, Google and email sign-up units render nothing while the embedded wallet is signed in, and a divider hides itself when nothing renders above or below it or when it follows another divider. A sign-up sheet opened over a live session, to add a Solana wallet for instance, no longer offers a second login that would re-authenticate over it. In the EVM-only installed-wallets list a wallet that is already connected reads as CONNECTED and is not connectable, as it already was in the multichain list.
- 12a4adc: feat: `SignUp.X`, an X login row for a composed sign-up page. `SignUp.Default` does not include it, because the project needs its own verified X app. Like the other embedded-wallet rows, it renders nothing while the embedded wallet is signed in. The `AuthMethod` type includes `'x'`.
- Updated dependencies [12a4adc]
- Updated dependencies [12a4adc]
- Updated dependencies [12a4adc]
  - @zerodev/wallet-core@0.0.10
  - @zerodev/react-ui@0.1.2
  - @zerodev/wallet-react@0.0.14
  - @zerodev/wallet-data@0.3.1

## 0.3.0

### Minor Changes

- d781f0b: feat: `TxHistory` works without a Data API URL. `dataApi` and `dataApi.baseUrl` are optional, so `<TxHistory />` shows mainnet history and `<TxHistory dataApi={{ environment: 'testnet' }} />` shows testnet history.

### Patch Changes

- Updated dependencies [d781f0b]
  - @zerodev/wallet-data@0.3.0

## 0.2.2

### Patch Changes

- 672dcb0: feat: export `TxHistoryStatus`, `AssetFallback` and `StackedAsset`, the types of `TxHistoryEntry`'s fields, so a custom row component can name them.
- 672dcb0: fix: `TxHistory` hides **Load more** when the last page has `hasMore: false`. The Data API sends a `next` cursor on any page that has items, so a wallet with fewer than 100 transactions got a button that loaded an empty page. `useTransactionHistory` is unchanged, and `hasNextPage` still follows `next`.
- 672dcb0: feat: re-export `useTransactionHistory`, `dataApiChainId`, `eip155ChainId`, `DataApiChainId` and `DataApiEnvironment` from `@zerodev/wallet-data`, and name the `dataApi` prop type `TxHistoryDataApi`. An app that renders `TxHistory` can call the hook with the same object, for example to `waitForTransaction` after sending, without installing a second package.
- 672dcb0: feat: `onClose` is optional on `TxHistory` and `TxHistoryView`. Without it the close button is not rendered, so the widget can sit inline in a page or a tab.
- Updated dependencies [672dcb0]
- Updated dependencies [672dcb0]
  - @zerodev/wallet-data@0.2.0

## 0.2.1

### Patch Changes

- Updated dependencies [69c492f]
- Updated dependencies [0667c7a]
- Updated dependencies [27fd57f]
  - @zerodev/wallet-core@0.0.9
  - @zerodev/wallet-data@0.1.1
  - @zerodev/wallet-react@0.0.13

## 0.2.0

### Minor Changes

- 8525c0d: `<TxHistory />` now shows the connected ZeroDev wallet's real transaction
  history from the Data API, with a details page for each transaction. The
  `History` list view, the `TransactionDetails` view, the `TxHistoryView` screen
  that `TxHistory` renders over its fetch, `toTxHistoryEntry`, and the
  `HistoryFeed` type are exported for custom layouts and custom data sources. A ready `HistoryFeed` can
  carry `loadMoreError`, so the list stays rendered when loading the next page
  fails.

  A line above the list shows how old the first page is ("Updated 2 min ago",
  from the response's `cache.fetchedAt`) and offers Refresh, which fetches the
  first page past the Data API cache. Each refresh spends one lookup from the
  wallet's monthly budget, so the button locks for 10 seconds after a click and
  is hidden, with Load more, once the budget is spent or the session has expired.
  Refresh and Load more wait for each other, since either request would cancel
  the other. A failed refresh or background refetch keeps the list and shows the
  error in that line instead of replacing the list.
  A ready `HistoryFeed` requires `refreshing` and `refresh`, and can carry
  `updatedAt` and `refreshError`.

  With no wallet connected, `TxHistory` asks the user to sign in once wagmi has
  finished restoring any saved session; `HistoryFeed` has a `disconnected` member
  for it. A first page with no row to show still offers Load more when the server
  has more pages.

  **Breaking:** `TxHistory` no longer accepts `entries` or `onSelectEntry`. It
  requires a `dataApi` prop (`{ baseUrl, environment?, chainIds? }`) and owns the
  fetch and the details step. The `TxHistoryStep` type is removed.
  `TxHistoryEntry` replaces `chainName` and `chainIconUrl` with
  `chain: { name, iconUri? }`, renames `timestamp` to `timestampMs`, drops `destChainName` and `destChainIconUrl`, and
  makes `value` optional. `@zerodev/wallet-data` is a new dependency and
  installs with this package; there are no new peer dependencies.

  Rows and the details hero describe what came in when a transaction has two
  sides (a swap, or a mint paid in a token), so a paid mint headlines the NFT and
  the details page shows a card for each side. An approval shows its allowance,
  "Unlimited" for the max uint, and a revoke shows the bare unit. A collection
  approval shows the collection name. An NFT held in quantity carries a count.

  The details page is headed by the row's title, so a sent and a received
  transaction no longer look alike. A row keeps its token unit visible while a
  long amount truncates (`TxHistoryEntry.unit`). USD values under a cent read as
  "<$0.01". A 401 error no longer offers "Try again", since only a new sign-in
  fixes an expired session. A spent monthly Data API budget reads "Transaction history is
  unavailable until next month" and offers no retry either.

  Rows show the asset's image with the operation as a badge, falling back to the
  operation glyph (`TxHistoryEntry.imageUri`). A token
  without a symbol reads "Unknown token" and the details page lists its
  contract address. The details hero shows initials when an asset has no image
  and the operation icon when a transaction has no asset. A bid with no asset
  reads "Placed bid".

### Patch Changes

- 8525c0d: A chain icon in the transaction history list or details page that fails to
  load is hidden, leaving the chain name. The README documents the Content
  Security Policy directives the kit and `<TxHistory />` need.
- Updated dependencies [8525c0d]
- Updated dependencies [8525c0d]
- Updated dependencies [2ebaa90]
- Updated dependencies [2ebaa90]
- Updated dependencies [2ebaa90]
- Updated dependencies [a375197]
- Updated dependencies [8525c0d]
- Updated dependencies [2ebaa90]
- Updated dependencies [2ebaa90]
- Updated dependencies [2ebaa90]
- Updated dependencies [2ebaa90]
  - @zerodev/react-ui@0.1.1
  - @zerodev/wallet-data@0.1.0
  - @zerodev/wallet-react@0.0.12

## 0.1.1

### Patch Changes

- Updated dependencies [73ab101]
  - @zerodev/wallet-core@0.0.8
  - @zerodev/wallet-react@0.0.11

## 0.1.0

### Minor Changes

- 472ecab: feat: external Solana wallet login beside the EVM side. Installed Wallet Standard wallets (`SignUp.InstalledWallets` and `SignUp.Wallet` with a `solana` namespace; a wallet installed for both chains asks which to connect) and a WalletConnect `solana` session (`zeroDevWalletConnect({ solana: true })`, `SignUp.SolanaWalletConnect`) connect into the kit's own Solana slot; `useSolanaWallet` relays signing to the wallet. `useZeroDevWalletKit` reads and drives both namespaces through one adapter interface, with `connect` / `disconnect` that know the cross-namespace rules, `isReconnecting` for the restore window, and `AuthFlowDismissedError` as a cancellation. `useWalletInfo('solana')` names the Solana wallet.
- 8ef260c: Theme switching. The theme is two attributes on `<html>` (or any ancestor): `data-zd-mode` (`light`, `dark`, or `system` to follow `prefers-color-scheme`) and `data-zd-brand` (`branded` or `plain`). The stylesheet carries a `:where()` block per brand keyed on them, and any `--zd-*` custom property can be overridden from the host's stylesheet. No React API is involved: there is no `theme` prop, and no theme exports. Tooltips and dropdowns portal into the shared root under `document.body`, which inherits the theme from `<html>` like everything else. `ZeroDevLogo` gains `tone="auto"`, which follows the theme, and `PoweredBy` uses it. The dark variants ship once the design states their remaining values; until then a dark mode keeps the light values.

  The `@import` of the token stylesheet now precedes `@config` in every package stylesheet: Vite inlines imports before Tailwind runs and drops one that follows another statement, which left Storybook without any token.

### Patch Changes

- 3a264e2: The dark themes. The stylesheet states every plain dark value, so `data-zd-brand="plain"` with `data-zd-mode="dark"` (or `system` under a dark colour scheme) now applies; the dark surface tints follow the wallet screens in the design file. Branded dark is held back until the card's art has a dark design and keeps the light values for now. The bottom sheet sits on the card base in every theme, so it masks what it covers in dark too, and the QR code draws its own white quiet zone, so a scan never depends on the theme around it. The plain brand drops the decorative layers: the gradient border ring becomes a flat band (`bg-frame-ring`), the card glow a flat frosted surface, the sheet gradient goes, and every surface gets a 1px border, keyed on `data-zd-brand` like the colours. The animated blob above the sign-up heading is removed from every theme, branded light included, along with its 540KB video asset. The sign-up subtitle and the "Powered by" label read in the secondary text colour, as the screens specify.
- a785dc4: Screens and components colour themselves through the semantic tokens instead of palette classes, so the upcoming themes can restyle them. Where the previous value had no token, the nearest design-system token applies: the sign-up divider, wallet-sheet tiles and skeletons move to the 10% ink tint, the QR card border to 30% ink, off-white tiles to the 80% neutral surface, and the raw-request panels to the bright surface. Small labels that sat at 60% ink or Tailwind's gray-500 (the wallet sheet's inactive tab, the pending-request count, the raw-data and method captions) take the secondary text token rather than tertiary: tertiary is 50% ink, about 3.6:1 on the light card, under the 4.5:1 small text needs.
- b4196f6: Add the semantic colour token layer behind the upcoming themes: a Tailwind `@theme` block in `@zerodev/react-ui` declaring every background, text, icon and border token of the design system with the current (branded light) values, which Tailwind turns into `--zd-*` custom properties on `:root` and `zd:bg-*` / `zd:text-*` / `zd:text-icon-*` / `zd:border-*` utilities, all shipped in the compiled stylesheets so an app without a Tailwind build can use them. No component reads them yet, so nothing changes visually.
- Updated dependencies [472ecab]
- Updated dependencies [6ca76ab]
- Updated dependencies [3a264e2]
- Updated dependencies [12ef03e]
- Updated dependencies [33148ac]
- Updated dependencies [7e57555]
- Updated dependencies [8ef260c]
- Updated dependencies [b4196f6]
  - @zerodev/react-ui@0.1.0

## 0.0.15

### Patch Changes

- 60666a9: Send an `X-SDK-Version` header on every KMS request so ZeroDev can see which SDK package and version each project runs. Apps using the UI kit report `@zerodev/wallet-react-ui@<version>`, React apps `@zerodev/wallet-react@<version>`, and core-only apps `@zerodev/wallet-core@<version>`. Requests sent directly to Turnkey don't carry it.
- Updated dependencies [60666a9]
  - @zerodev/wallet-react@0.0.10
  - @zerodev/wallet-core@0.0.7

## 0.0.14

### Patch Changes

- Updated dependencies [15716b2]
  - @zerodev/wallet-react@0.0.9
  - @zerodev/wallet-core@0.0.6

## 0.0.13

### Patch Changes

- 3ac022b: fix: no stray back arrow after signing in with an external wallet and logging out

  `goToStep(null)` now clears the step history. Ending the flow used to push the
  current step onto the history, and an external wallet's disconnect never runs
  the kit's `reset()`, so the next open of the widget showed a back arrow that
  led nowhere.

- c1b16c0: design: SRA widget design-review pass, second round

  react-ui:

  - `TokenSummary` promoted from wallet-react-ui's internals and generalized:
    `fiatValue`/`cryptoAmount` become display-agnostic
    `primaryValue`/`secondaryValue` (secondary now optional), and the tile
    gains an optional `badgeLogoUrl` chain badge.
  - `ProgressStep` marks restyle per the design: 18px, done = soft orange disc
    with an orange check (was solid orange/white), connector at full orange.
  - `SelectIcon` chevron rotates to face up while the panel is open, animated
    both ways.
  - Every info affordance switches to the thin `info-outline` glyph at 14px —
    `DataRow` used it for warning rows only, `ProgressStep` and the fee rows
    used the filled 12px disc.
  - `info-outline` glyph rotated 180° so the dot sits above the stem.

  smart-routing-address-react-ui:

  - Transaction-details page redesigned (Figma 20002:37994): single delivered
    hero via `TokenSummary` (destination token tile + chain badge) replaces
    the source→destination card pair, plus a "From" row with the deposited
    amount; network-row chain logos bump to 18px and the explorer link's icon
    inherits the link's ink. The design's fiat secondary line is omitted — SRA
    fee estimates carry no USD pricing.
  - Deposit rows report the terminal state as "Delivered"; the interim
    "Received" status is gone.
  - "Estimated fee" / "Total fee" values are clickable as a whole (not just
    the arrow) and their disclosure chevron animates with open state.
  - The "Arrives as" destination-chain pill skeletons alongside the token pill
    while the route loads.

- ee8de5e: fix: magic-link verification no longer dead-ends on `/verify?code=…`

  - The persisted OTP session is now restored before base connector setup.
    Verification raced the restore: `auth.initialize()` (a synchronous
    localStorage read) only ran after `await connector.setup?.()`, whose async
    work (wallet creation, session validation) could be slow or fail.
    `Verifying` reads the session once on mount, so landing on the magic link
    before the restore finished stripped the code from the URL and silently
    dropped the flow. The restore now runs first, synchronously inside wagmi's
    `createConfig`, so the session is always in the store before any React
    effect can observe it.
  - Opening a magic link with no pending OTP session (expired, already used,
    or a browser that never started the email flow) now shows a "Link
    Expired" error with a path back to sign-in, instead of stripping the code
    and rendering nothing.

- 71e9acf: fix: say when the wallet is still holding an earlier connection request

  Closing a wallet popup without answering leaves the request open in the
  extension. The wallet answers the next attempt with EIP-1193 `-32002` instead
  of prompting again, which the connecting page reported as a failure — often as
  raw JSON-RPC text, or `[object Object]` when the wallet threw a bare object.

  That case now reads "Request waiting in {wallet}", rendered as a waiting state
  rather than an error, and tells the user to approve or dismiss the request from
  the wallet's toolbar icon before trying again.

  Any error object without a usable message now falls back to a plain sentence
  with its numeric code, so `[object Object]` can no longer reach the screen.

- a746117: fix: declining an external wallet connection now says so

  Rejecting the request in the wallet returned the user to the sign-in options
  with no explanation. The connecting page now shows "Request declined" with the
  wallet's name, and offers Try again alongside the other sign-in methods.

  A rejection is also recognised in every shape wallets throw it: an `Error`
  carrying EIP-1193 `code: 4001` with a generic name, the raw JSON-RPC object
  wagmi's injected connector rethrows, or either nested under `cause`. Only
  viem's named error was matched before, so a rejection from those wallets was
  reported as a failure.

- c28a1b3: fix: picking an external wallet no longer freezes the sign-up page

  A wallet that is locked, or whose popup the user closed without answering,
  never replies to `connect()`. The sign-up page disabled every button while that
  request was pending, so it sat frozen with no message and no way out.

  Picking an external wallet now moves to a `wallet-connecting` step that names
  the wallet it is waiting on and always offers a way back to the other sign-in
  methods. The page owns the `connect()` call, so a wallet approved after the
  user leaves still closes the widget, and re-picking a wallet whose request is
  still open re-adopts it rather than sending one the wallet would reject. A
  failure that is not a user rejection is reported on the page instead of the
  sign-up screen that used to show it.

- Updated dependencies [c1b16c0]
- Updated dependencies [eccfccb]
  - @zerodev/react-ui@0.0.9

## 0.0.12

### Patch Changes

- 2fe1800: feat: WalletConnect pairing for external wallets

  wallet-react-ui:

  - New export `zeroDevWalletConnect` — WalletConnect connector preconfigured
    for the kit.
  - New sign-up unit `SignUp.WalletConnect` — generic pairing row with a QR
    sheet.
  - `SignUp.Wallet` and `SignUp.MoreWallets` open a WalletConnect pairing
    sheet (QR + deep link) for wallets not present in the browser; on mobile,
    signing requests deep-link into the connected wallet app.
  - fix: duplicate wallet entries in wallet in-app browsers; expired pairing
    proposals now surface an error with retry.

  ```tsx
  connectors: [
    zeroDevWallet({ ... }),
    zeroDevWalletConnect({ projectId: 'your-reown-project-id' }),
  ]

  <SignUp>
    <SignUp.InstalledWallets />
    <SignUp.WalletConnect />
    <SignUp.MoreWallets />
  </SignUp>
  ```

  react-ui:

  - New export: `QrCode` (+ `QrCodeProps`). Adds the `uqr` dependency.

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

- Updated dependencies [2fe1800]
- Updated dependencies [2fe1800]
- Updated dependencies [b3eaf7c]
  - @zerodev/react-ui@0.0.8
  - @zerodev/wallet-react@0.0.8

## 0.0.11

### Patch Changes

- 0b7ba46: fix: stop applying a global CSS reset to the host app

  `styles.css` shipped Tailwind's preflight, a global reset that hit every
  element on the consumer's page: margins, heading sizes, button chrome, fonts.
  All SDK styling now stays inside a `.zd-scope` boundary.

  The SDK's CSS is deliberately not wrapped in `@layer`: unlayered author CSS
  beats all layered CSS, so the widget styling holds up in a Tailwind host app
  regardless of stylesheet import order (a layered version would lose to the
  host's preflight whenever the host's layers happen to be declared later).

- Updated dependencies [0b7ba46]
  - @zerodev/react-ui@0.0.7

## 0.0.10

### Patch Changes

- Updated dependencies [82781ea]
  - @zerodev/wallet-core@0.0.5
  - @zerodev/wallet-react@0.0.7

## 0.0.9

### Patch Changes

- Updated dependencies [118ad87]
- Updated dependencies [a609a7d]
- Updated dependencies [dfb4daa]
- Updated dependencies [2757a61]
  - @zerodev/react-ui@0.0.6
  - @zerodev/wallet-react@0.0.6
  - @zerodev/wallet-core@0.0.4

## 0.0.8

### Patch Changes

- feac477: feat: sign in with external wallets from the SignUp page

  New composable units on the `SignUp` compound. Connecting an external wallet
  makes it the active wagmi connection and closes the embedded-wallet flow.

  - `SignUp.Wallet` pins one wallet as its own row. `walletId` is the new
    `WalletId` union (e.g. `'metamask'`): the row connects when a live connector
    claims the wallet (browser extension or configured SDK connector, with an
    INSTALLED badge for announced extensions) and links to the vendor's download
    page otherwise.
  - `SignUp.InstalledWallets` auto-discovers announced (EIP-6963) extensions:
    one badged row per wallet, nothing when none are installed.
    `excludeWalletIds` hides wallets by guide id or rdns (dedupe against a
    pinned `SignUp.Wallet` row); `maxWallets` caps the list (default 4, known
    wallets ranked first).
  - `SignUp.MoreWallets` adds a row that opens an overlay sheet with the full
    wallet grid — every known wallet plus any other live connector.
  - New exported type `WalletId`; `AuthMethod` gains `'external-wallet'`.

  ```tsx
  <SignUp>
    <SignUp.Email />
    <SignUp.Divider />
    <SignUp.Wallet walletId="metamask" />
    <SignUp.InstalledWallets excludeWalletIds={["metamask"]} />
    <SignUp.MoreWallets />
  </SignUp>
  ```

## 0.0.7

### Patch Changes

- 483abc2: feat: composable sign-up via `<SignUp>` and rename `AuthFlow` → `ConnectWallet`

  The auth UI is now assembled by composition instead of connector config. Which
  methods appear — and how — is decided by the components you render, not an
  `enabledMethods` array.

  - `<ConnectWallet>` (was `AuthFlow`) renders the active auth step. New props:
    `renderSignUp` (supply your own `SignUp` composition), `logo` (brand mark in
    the top nav — moved off the connector), plus the existing `size` / `onClose`.
  - New `<SignUp>` compound export — the sign-up page as composable units:
    `SignUp.Default` (canonical page), `SignUp.Passkey`, `SignUp.Google`,
    `SignUp.Email`, `SignUp.Divider`. The root owns the consent gate
    (`termsAndConditionsUrl` / `privacyPolicyUrl`) and the email flow
    (`emailAuthMethod`), and disables sibling methods while one is in flight.
  - New `EmailAuthMethod` type (`'magicLink' | 'otp'`).
  - The sign-up card now fits its content (fewer methods → shorter card) up to
    the standard height.

  ```tsx
  // default page, configured
  <ConnectWallet
    logo={<YourLogo />}
    renderSignUp={() => (
      <SignUp.Default emailAuthMethod="otp" termsAndConditionsUrl="…" />
    )}
  />

  // or compose your own
  <ConnectWallet
    renderSignUp={() => (
      <SignUp emailAuthMethod="otp">
        <SignUp.Google />
        <SignUp.Divider />
        <SignUp.Email />
      </SignUp>
    )}
  />
  ```

- Updated dependencies [8769b2c]
  - @zerodev/wallet-core@0.0.3
  - @zerodev/wallet-react@0.0.5

## 0.0.6

### Patch Changes

- Updated dependencies [8bd66e2]
- Updated dependencies [c8dceeb]
- Updated dependencies [e7f08b4]
- Updated dependencies [b41535d]
  - @zerodev/wallet-react@0.0.4
  - @zerodev/wallet-core@0.0.2
  - @zerodev/react-ui@0.0.5

## 0.0.5

### Patch Changes

- Updated dependencies [61aaa41]
- Updated dependencies [51b0199]
- Updated dependencies [07fd578]
- Updated dependencies [4d08a5e]
  - @zerodev/react-ui@0.0.4

## 0.0.4

### Patch Changes

- dba45ee: Widened wagmi and @wagmi/core peer dependency ranges to ^2.19.0 || ^3.0.0 and ^2.22.0 || ^3.0.0 respectively.
- Updated dependencies [fbab121]
- Updated dependencies [107915a]
- Updated dependencies [7e6a682]
  - @zerodev/react-ui@0.0.3
  - @zerodev/wallet-react@0.0.3

## 0.0.3

### Patch Changes

- Updated dependencies [4590297]
  - @zerodev/wallet-react@0.0.2

## 0.0.2

### Patch Changes

- feat: AuthFlow now accepts an optional size prop ('sm' | 'md' | 'lg') to render the wallet UI at small/medium/large scale, backed by @zerodev/react-ui's density-scaled sizing. Backward compatible — omitting size keeps the previous default.

- Updated dependencies
  - @zerodev/react-ui@0.0.2

## 0.0.1

Initial public release.

- Prebuilt React wallet UI kit for ZeroDev: drop-in `AuthFlow` login UI and the `zeroDevWallet` kit connector, built on `@zerodev/wallet-react`.
- `useAuth` hook to drive the auth flow; ships its own stylesheet (`@zerodev/wallet-react-ui/styles.css`).
- Depends on `@zerodev/wallet-core`, `@zerodev/wallet-react`, and `@zerodev/react-ui` (all `0.0.1`).
