# @zerodev/react-ui

## 0.1.2

### Patch Changes

- 12a4adc: fix: the `xTwitter` icon is a vector that takes the current text colour, instead of an embedded bitmap.

## 0.1.1

### Patch Changes

- 8525c0d: `InfoCard` accepts an `imageFallback` node, drawn in the image tile when `imageSource` is absent or fails to load. `TokenSummary` draws its `tokenFallback` when `tokenLogoUrl` fails to load, not only when it is absent. `TokenSummary` also accepts `primarySize` (`'h1' | 'h2' | 'h3'`, default `'h1'`) for a headline that is too long for the largest size.
- 8525c0d: `InfoCard` and `TokenSummary` no longer draw the chain badge when its image
  fails to load. Before, the browser's broken-image glyph showed in its place.
- 8525c0d: `TokenSummary` truncates a headline or secondary line that is wider than the
  card instead of overflowing it. `InfoCard` does the same for its title and
  subtitle when given `truncate`. A long headline wraps to a second line before it is clipped. `TokenSummary` accepts a `tokenFallback` node for the tile when there is no logo.

## 0.1.0

### Minor Changes

- 6ca76ab: Branded dark ships, so every cell of the grid applies. The card's art gains a dark drawing: the gradient ring stays as it is, the card sits on it as the dark variant's frosted ink surface so the ring's orange and blue glow through, and a soft off-white haze rises from the bottom edge where the design lays its blurred blob. A `zd:dark:` variant, declared beside `zd:plain:` in `tokens.css` and following the OS scheme under `system`, picks the drawing. The branded dark values key on the mode alone, so a host that sets only `data-zd-mode` on `<html>` gets them.
- 3a264e2: The dark themes. The stylesheet states every plain dark value, so `data-zd-brand="plain"` with `data-zd-mode="dark"` (or `system` under a dark colour scheme) now applies; the dark surface tints follow the wallet screens in the design file. Branded dark is held back until the card's art has a dark design and keeps the light values for now. The bottom sheet sits on the card base in every theme, so it masks what it covers in dark too, and the QR code draws its own white quiet zone, so a scan never depends on the theme around it. The plain brand drops the decorative layers: the gradient border ring becomes a flat band (`bg-frame-ring`), the card glow a flat frosted surface, the sheet gradient goes, and every surface gets a 1px border, keyed on `data-zd-brand` like the colours. The animated blob above the sign-up heading is removed from every theme, branded light included, along with its 540KB video asset. The sign-up subtitle and the "Powered by" label read in the secondary text colour, as the screens specify.
- 8ef260c: Theme switching. The theme is two attributes on `<html>` (or any ancestor): `data-zd-mode` (`light`, `dark`, or `system` to follow `prefers-color-scheme`) and `data-zd-brand` (`branded` or `plain`). The stylesheet carries a `:where()` block per brand keyed on them, and any `--zd-*` custom property can be overridden from the host's stylesheet. No React API is involved: there is no `theme` prop, and no theme exports. Tooltips and dropdowns portal into the shared root under `document.body`, which inherits the theme from `<html>` like everything else. `ZeroDevLogo` gains `tone="auto"`, which follows the theme, and `PoweredBy` uses it. The dark variants ship once the design states their remaining values; until then a dark mode keeps the light values.

  The `@import` of the token stylesheet now precedes `@config` in every package stylesheet: Vite inlines imports before Tailwind runs and drops one that follows another statement, which left Storybook without any token.

### Patch Changes

- 472ecab: feat: `solana` icon, used by the chain choice under a multichain wallet row in `@zerodev/wallet-react-ui`.
- 12ef03e: Non-branded light: the band around the card takes the value the wallet screens render, a mid grey (`#82817f`, the design's 50% off-white over its canvas, baked opaque like the dark band), so the frosted card reads as a light grey panel inside a darker frame instead of blending into it.
- 33148ac: Primitives colour themselves through the semantic tokens instead of palette classes and inline colours, so the upcoming themes can restyle them. `Wrapper` sets its surface through a class (`zd:bg-bright-*`) rather than an inline style, so a `className` can now override it. Where the previous value had no token, the nearest design-system token applies: Badge primary 40%→50% white, Switch track 70%→50% white and off-thumb 30%→50% ink, skeleton tints 15%→10% ink, the solid Wrapper surface 80%→100% white, the Tooltip fill to solid ink.
- 7e57555: The deposit screens colour themselves through the semantic tokens instead of the palette, so they follow the four themes: plain and branded, light and dark. Status text, the copy-address button, the token discs, skeletons and the QR tile all read from tokens; the layout and components are unchanged. In branded light a few colours snap to their nearest token value, as the wallet screens did: the copy-address button goes from 90% to full ink, the fee breakdown's secondary figures from 70% to 80% ink, row labels from 60% to 50%, and skeletons from 15% to 10%. `DataRow`'s warning card takes the brand-tertiary tint the design binds, the same peach in light and a neutral tint in dark.
- b4196f6: Add the semantic colour token layer behind the upcoming themes: a Tailwind `@theme` block in `@zerodev/react-ui` declaring every background, text, icon and border token of the design system with the current (branded light) values, which Tailwind turns into `--zd-*` custom properties on `:root` and `zd:bg-*` / `zd:text-*` / `zd:text-icon-*` / `zd:border-*` utilities, all shipped in the compiled stylesheets so an app without a Tailwind build can use them. No component reads them yet, so nothing changes visually.

## 0.0.9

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

## 0.0.8

### Patch Changes

- 2fe1800: feat: BottomSheet brand glow

  BottomSheet content now sits on a brand-colored gradient backdrop.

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

## 0.0.7

### Patch Changes

- 0b7ba46: fix: stop applying a global CSS reset to the host app

  `styles.css` shipped Tailwind's preflight, a global reset that hit every
  element on the consumer's page: margins, heading sizes, button chrome, fonts.
  All SDK styling now stays inside a `.zd-scope` boundary.

  The SDK's CSS is deliberately not wrapped in `@layer`: unlayered author CSS
  beats all layered CSS, so the widget styling holds up in a Tailwind host app
  regardless of stylesheet import order (a layered version would lose to the
  host's preflight whenever the host's layers happen to be declared later).

## 0.0.6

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

## 0.0.5

### Patch Changes

- e7f08b4: feat: add `rotate-right` icon to the shared icon set. Available via `<Icon name="rotateRight" />`; used by the SRA widget's `ErrorRetryCard` to signal a retry affordance on address-creation / route / polling failures.
- b41535d: feat: promote `Section`, `MessageDetails`, and the `camelCaseToTitle` string util from `wallet-react-ui`'s internal `signing/components/*` and `shared/utils/common.ts` to the public `@zerodev/react-ui` package barrel so other consumers (smart-routing-address-react-ui, etc.) can reuse them.

  - `Section` — the collapsible/static bordered panel with a title, leading icon, and optional chevron toggle. Props (`title`, `iconName`, `collapsible`, `children`) unchanged.
  - `MessageDetails` — thin wrapper that renders a `Section` (`title="Message Details"`, `iconName="message"`) plus a `DataRow` per entry in `details`, using `camelCaseToTitle` on the keys.
  - `camelCaseToTitle(str)` — turn `"fromAddress"` into `"From Address"`; leaves already-cased strings (starting with uppercase) unchanged.

## 0.0.4

### Patch Changes

- 61aaa41: feat: promote `Screen`, `TopNav`, and `PoweredBy` from wallet-react-ui to `@zerodev/react-ui` so other consumers (smart-routing-address-react-ui, etc.) can reuse the outer card chrome. Also refactor `ArrowCardPair` to a pure-CSS anchor between the two cards — the floating arrow now stays glued to the seam even when the two cards have unequal heights, without a ResizeObserver.

  `TOP_NAV_HEIGHT` stays internal — `Screen` reads it via a relative import from `TopNav`; not re-exported from the package barrel.

  BREAKING (`TopNav`): renamed props to slot-based names so the component doesn't need a new prop every time we add a left-slot icon. `onBack` / `onClose` / `onHelp` → `onLeftButtonClick` / `onRightButtonClick`, plus optional `leftButtonIcon` / `rightButtonIcon` (default `chevronLeft` / `x`). e.g. the SRA help button is now `<TopNav onLeftButtonClick={onHelp} leftButtonIcon="question" onRightButtonClick={onClose} />`.

- 51b0199: feat: rewrite `QrModal` on Radix Dialog (via the `radix-ui` umbrella peer dependency) and ship a shadcn-style set of composable sheet primitives:

  - **`BottomSheet`** — `Dialog.Root` re-export; consumer holds the `open`/`onOpenChange` state here.
  - **`BottomSheetContent`** — bottom-anchored chrome (portal + backdrop + slide-up panel with `data-[state]` animations). Only takes `children` and `className`.
  - **`BottomSheetTitle`** — styled `Dialog.Title`, `sr-only` by default for a11y; consumers who want a visible header render their own heading inside `BottomSheetContent`.
  - **`BottomSheetClose`** — `Dialog.Close` re-export; wrap any action button in it and it dismisses the sheet.

  Usage:

  ```tsx
  <BottomSheet open={isOpen} onOpenChange={setIsOpen}>
    <BottomSheetContent>
      <BottomSheetTitle>{title}</BottomSheetTitle>
      {content}
      <BottomSheetClose asChild>
        <Button text="Cancel" />
      </BottomSheetClose>
    </BottomSheetContent>
  </BottomSheet>
  ```

  `QrModal` composes these internally; its public API stays `{ open, onOpenChange, address, onCopy }`. Radix owns focus trap, ESC, backdrop dismissal, `aria-modal`, and mount-through-exit-animation. Open/close animation is CSS-only via `data-[state=open|closed]` variants bound to Tailwind keyframes (`sheet-in` / `sheet-out` / `backdrop-in` / `backdrop-out`).

  BREAKING (`Screen`): removed the `overlay` prop — sheets now render as children of `Screen` and portal themselves into the card frame via `useScreenOverlayContainer()`.

- 07fd578: feat: rewrite `ListItem` around composition slots — `icon`, `subtitle`, and `trailing` take any ReactNode, so new row variants no longer grow the prop API.

  - **`icon`** — leading tile content (an `<img>`, a brand mark, or the new `ListItemIcon` preset, which ships the standard sizing/color and merges `className` overrides).
  - **`subtitle`** — polymorphic secondary line: a plain string keeps the auto-styled text; any node (e.g. `<Badge />`) renders as-is. Replaces the separate `badgeProps`; the title column now uses a uniform `gap-1`.
  - **`trailing`** — right side of the row; the new `ListItemChevron` preset replaces the `chevron` boolean.
  - **`asChild`** — render the row into a child element (e.g. an `<a>`) via Radix Slot; the `asChild`/`children` pairing is enforced at the type level, so `children` without `asChild` is a compile error.

  ```tsx
  <ListItem
    title={wallet.name}
    icon={<ListItemIcon name="wallet" />}
    subtitle={<Badge text="INSTALLED" />}
    trailing={<ListItemChevron />}
    onClick={select}
  />

  <ListItem asChild title="Get MetaMask" trailing={<ListItemChevron />}>
    <a href={downloadUrl} target="_blank" rel="noopener noreferrer" />
  </ListItem>
  ```

  BREAKING (`ListItem`): removed `iconName`, `imageUri`, `badgeProps`, `details`, `chevron`, and the unused `alert` variant (no consumers on main or in any open PR). Former `details` content is a one-liner in the `trailing` slot (see `TxGasFees`). `ListItemProps` is now a type alias (base props intersected with the asChild union), no longer an interface — `extends ListItemProps` becomes `& ListItemProps`.

- 4d08a5e: feat: add `Pill` and shadcn-style `Select` primitives.

  - `Pill`: label + logo pill with optional `trailingIcon` slot, keyboard-accessible when `onClick` is supplied. Renders a dimmed display variant when `disabled`.
  - `Select` primitives (`Select`, `SelectTrigger`, `SelectContent`, `SelectItem`, `SelectValue`, `SelectGroup`, `SelectSeparator`, `SelectIcon`, `SelectItemText`) wrap Radix `Select` with the design-system styles. `SelectTrigger` supports `asChild` so callers can wrap any styled trigger (e.g. `Pill`) without duplicating chevron/keyboard glue. `SelectContent` renders as a portaled popper; panel width defaults to the trigger via `--radix-select-trigger-width` and can be widened with an inline `style={{ width: '…' }}`. Pass `textValue` on `SelectItem` for typeahead when children aren't plain text.
  - New peer dependency: `radix-ui`.

## 0.0.3

### Patch Changes

- fbab121: feat: promote `ArrowCardPair` (and `ArrowView`) to `@zerodev/react-ui`. Previously local to wallet-react-ui's signing pages; now a shared primitive available to other consumers (e.g. smart-routing-address-react-ui's Deposit flow).
- 7e6a682: feat: add DataRow primitive with `leading` / `trailing` / `info` slots and a `warning` variant. Unifies wallet-react-ui's internal DataRow and smart-routing-address-react-ui's LabeledValueRow; wallet-react-ui now consumes it from `@zerodev/react-ui`.

## 0.0.2

### Patch Changes

- feat: Density-scaled spacing system: components size from a density token instead of hardcoded pixels, with sensible default tokens built in. Enables sm/md/lg size

## 0.0.1

Initial public release.

- Shared React UI primitives (components, icons, and design tokens) used by `@zerodev/wallet-react-ui`.
