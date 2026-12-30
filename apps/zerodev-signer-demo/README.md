# ZeroDev Wallet Demo

## Prerequisites

- [Node.js](https://nodejs.org): the version in the repo root `.nvmrc` (see [CONTRIBUTING.md](../../CONTRIBUTING.md))
- [pnpm](https://pnpm.io/)

The Vercel project for this app pins its Node major in the project settings
(Node.js Version, currently 24.x), not in the repo. Do not add `engines` to
this app's `package.json`: pnpm checks every workspace project's `engines`
during the root install, and Vercel would auto-select the newest major that
matches the range rather than the one CI runs.

For gasless transactions (EIP-7702), you'll also need a [ZeroDev](https://dashboard.zerodev.app) account to get a bundler RPC URL.

## Installation

1. Clone the repository and install dependencies:

```bash
pnpm install
```

## Environment Configuration

1. Copy the environment example file:

```bash
cp .env.example .env
```

2. Edit `.env` and fill in the required credentials:

```
NEXT_PUBLIC_SEPOLIA_RPC_URL=
NEXT_PUBLIC_BASE_SEPOLIA_RPC_URL=
NEXT_PUBLIC_ZERODEV_PROJECT_ID=
```

### Earn tab

The Earn tab deposits into mainnet yield vaults through the hosted
[Earn API](https://docs.zerodev.app/onramp/earn) (`@zerodev/earn`). It needs:

- A ZeroDev project allowlisted for Earn whose origin allowlist includes the host you run on
  (`localhost:3000` for local dev). It defaults to `NEXT_PUBLIC_ZERODEV_PROJECT_ID`; set
  `NEXT_PUBLIC_EARN_PROJECT_ID` to use a different project.
- Optional `NEXT_PUBLIC_ARBITRUM_RPC_URL` / `NEXT_PUBLIC_BASE_RPC_URL`, since the tab adds Arbitrum
  One and Base to the wagmi config next to the testnets.
- Optional `NEXT_PUBLIC_EARN_SERVER_URL` to point at a self-hosted or staging Earn server.

Deposits are real mainnet transactions. Every deposit funds a Smart Routing Address; the tab keeps a
local deposit history so the SRA stays recoverable if a deposit is interrupted.

### Transaction history

The History pill on the dashboard opens `<TxHistory />` from
`@zerodev/wallet-react-ui`. It reads ZeroDev's hosted Data API. Set
`NEXT_PUBLIC_DATA_API_BASE_URL` to use another origin, for example when the
project lives on a staging or local KMS.

- **One environment at a time.** The selected chain picks it. On Sepolia or
  Arbitrum Sepolia the list is testnet history, on Arbitrum or Base it is
  mainnet history, across every configured chain of that environment the Data
  API covers.
- **Arbitrum Sepolia has no history.** It is the chain a new session starts
  on, and the Data API does not cover it, so a mint there never appears. The
  pill's tooltip says so, and so does a note above the history card, which
  then lists Sepolia. Switch to Sepolia to see a mint in History.
- **New transactions appear on their own.** After a mint or a batch the
  dashboard calls `waitForTransaction` on the same cache entry the widget
  reads, which polls for up to about 51 seconds. Once the Data API has the
  transaction, it is in the list when History opens.
- **Works for the ZeroDev embedded wallet only.** With MetaMask or another
  external wallet connected, the widget says history is not available.

The code is in `src/app/dashboard/page.tsx`: one `dataApi` object goes to both
`useTransactionHistory` and `<TxHistory />`.

### Solana (pre-release)

Solana wallets (Phantom, Solflare, Backpack via the Wallet Standard) are behind a flag. Set
`NEXT_PUBLIC_SOLANA_ENABLED=true` to show the Solana option in the playground's Installed Wallets
unit, the Solana address row on the dashboard and the "Sign with Solana" button. Unset, the demo
is EVM-only.

## Running the Application

1. Start the development server:

```bash
pnpm run dev
```

2. Open [http://localhost:3000](http://localhost:3000) in your browser
