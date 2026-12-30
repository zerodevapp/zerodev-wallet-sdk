# @zerodev/smart-routing-address-react-ui

## 0.0.10

### Patch Changes

- Updated dependencies [12a4adc]
  - @zerodev/react-ui@0.1.2

## 0.0.9

### Patch Changes

- Updated dependencies [8525c0d]
- Updated dependencies [8525c0d]
- Updated dependencies [8525c0d]
  - @zerodev/react-ui@0.1.1

## 0.0.8

### Patch Changes

- f8bc82e: Updates `@zerodev/smart-routing-address` to 1.0.3 and adds the Arc network (chain id 5042) to the supported chains, so USDC on Arc is offered as a deposit source.
- 7e57555: The deposit screens colour themselves through the semantic tokens instead of the palette, so they follow the four themes: plain and branded, light and dark. Status text, the copy-address button, the token discs, skeletons and the QR tile all read from tokens; the layout and components are unchanged. In branded light a few colours snap to their nearest token value, as the wallet screens did: the copy-address button goes from 90% to full ink, the fee breakdown's secondary figures from 70% to 80% ink, row labels from 60% to 50%, and skeletons from 15% to 10%. `DataRow`'s warning card takes the brand-tertiary tint the design binds, the same peach in light and a neutral tint in dark.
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

## 0.0.7

### Patch Changes

- 4a66110: fix: require zod >=4.6.6

  Raises the zod dependency floor from ^4.4.3 to ^4.6.6 so installs can no
  longer resolve a release affected by GHSA-mrhx-c7xc-m3w5 (memory exhaustion
  when validating oversized arrays). No API changes.

## 0.0.6

### Patch Changes

- 7287ef4: feat: migrate to @zerodev/smart-routing-address v1

  Addresses are created against the v1 manager by default
  (`SMART_ROUTING_ADDRESS_V1_0_0`); hosts can still pin a 0.2.x version via
  `config.version`, whose actions keep the legacy `fallBack`. `projectId` is
  sent as a first-class request parameter and `baseUrl` is passed as the bare
  server root. Source tokens without an available route are dropped by the
  server (`allowPartialRoutes`) instead of being filtered client-side, and the
  default source tokens follow the SDK's curated `SUPPORTED_TOKENS` map.
  Requires viem >=2.55.

## 0.0.5

### Patch Changes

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

- eccfccb: fix: extend the scoped CSS reset to SRA

  - `@zerodev/smart-routing-address-react-ui`'s `styles.css` no longer ships
    Tailwind's preflight (a global element reset that restyled the consumer's
    page) or named `@layer`s (layered SDK styles lose to a Tailwind host app
    whose own layers happen to be declared later) — all SDK styling now stays
    inside the `.zd-scope` boundary, matching react-ui and wallet-react-ui.
  - react-ui's scoped reset strips native input chrome from text-like fields
    (`appearance: none`) while checkbox/radio chrome survives (`appearance:
auto` carve-out), and the boundary element's own reset drops to zero
    specificity (`:where(.zd-scope)`).

- Updated dependencies [c1b16c0]
- Updated dependencies [eccfccb]
  - @zerodev/react-ui@0.0.9

## 0.0.4

### Patch Changes

- Updated dependencies [2fe1800]
- Updated dependencies [2fe1800]
  - @zerodev/react-ui@0.0.8

## 0.0.3

### Patch Changes

- Updated dependencies [0b7ba46]
  - @zerodev/react-ui@0.0.7

## 0.0.2

### Patch Changes

- 118ad87: feat(react-ui): promote `ProgressStep` to a shared primitive

  `ProgressStep` — one row of a vertical progress trail (status marker,
  connector line, label, info tooltip, trailing slot) — moves out of
  smart-routing-address-react-ui's `TransactionDetails` page into react-ui.

  - New exports: `ProgressStep`, `ProgressStepProps`, `ProgressStepStatus`.
  - The private `done`/`failed` booleans become a single
    `status: 'done' | 'active' | 'pending' | 'failed'` prop; `active` is new
    and renders a spinner marker for in-flight steps.
  - smart-routing-address-react-ui consumes the shared component; its
    Transaction Progress section is visually unchanged.

- a609a7d: design: SRA widget design-review pass

  react-ui:

  - `DataRow` warning variant keeps label/value in default ink — only the
    card tint stays orange — and its info icon switches to the new thin
    `info-outline` glyph (orange, half opacity).
  - New icons: `info-outline`, `clock-fill`; `line-loading` replaced with the
    design's rays glyph (the old hairline stroke was invisible at small sizes).

  smart-routing-address-react-ui:

  - Active-deposits card: retitled "Active Deposit", design paddings/row gaps,
    no more doubled left inset on tappable rows.
  - Past-deposits row became a ghost-Wrapper card with the orange `clock-fill`
    icon, 18px title, and hover treatment.
  - New full-width dark "Copy Address" button under the deposit address.
  - "Watching for your deposit…" only renders once the address exists.
  - Deposit page honours its bottom padding when content scrolls
    (`h-full` → `min-h-full`).

- 588ba64: feat: require `slippage` in `SmartRoutingAddressConfig`

  `@zerodev/smart-routing-address` 0.2.6 makes `slippage` a required
  `createSmartRoutingAddress` param (the SRA server no longer supplies a
  default), so the config field is now required too. The widget's
  "Max slippage" row always renders as a result. Pick values with care:
  tight slippage inflates `minDeposit`, which the server computes as
  ~fee / slippage.

- Updated dependencies [118ad87]
- Updated dependencies [a609a7d]
  - @zerodev/react-ui@0.0.6

## 0.0.1

### Patch Changes

- Initial public release. Ships the `SmartRoutingAddress` funding widget, the
  `SmartRoutingAddressProvider` context, and the `useSmartRoutingAddress` /
  `useDepositStatus` / `useNewDeposits` hooks — mount one component to give
  users a single deposit address that routes any supported token from any
  supported source chain into the recipient on the configured target chain,
  with live fee quotes (Across / Relay), pending + past deposit lists, and
  a per-deposit transaction-details view.

  ```tsx
  import {
    SmartRoutingAddress,
    SmartRoutingAddressProvider,
  } from "@zerodev/smart-routing-address-react-ui";
  import "@zerodev/smart-routing-address-react-ui/styles.css";
  import { arbitrum } from "viem/chains";

  <SmartRoutingAddressProvider
    config={{ projectId: "…", targetChainId: arbitrum.id }}
  >
    <SmartRoutingAddress recipient={recipient} onClose={close} />
  </SmartRoutingAddressProvider>;
  ```
