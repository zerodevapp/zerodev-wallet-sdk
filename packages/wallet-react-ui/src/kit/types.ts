import type { SolanaChain } from '@solana/wallet-standard-chains'
import type { Connector } from 'wagmi'
import type { WalletInfo } from '../auth/hooks/useWalletInfo.js'
import type { SolanaNetwork } from '../solana/networks.js'
import type { SolanaSigning } from '../solana/signing.js'
import type { SolanaConnection, SolanaStandardWallet } from '../solana/types.js'

/**
 * The chain families the kit connects external wallets for: EVM through
 * wagmi, Solana through the kit's own slot, and whatever adapters a host
 * registers. CAIP-2 namespace ids, as AppKit uses them. The keys of
 * `KitNamespaceMembersMap`, so an adapter adds its namespace by augmenting
 * that interface (and `KitWalletMap`, which must carry the same keys). The
 * embedded wallet (passkey, Google, email) is meant to join as its own
 * namespace later, with `connect({ method, authenticator })`.
 */
export type KitNamespace = keyof KitNamespaceMembersMap

export type KitAccountStatus =
  | 'disconnected'
  | 'connecting'
  | 'reconnecting'
  | 'connected'

/** What each namespace connects: a wagmi connector announced through
 * EIP-6963 for EVM, a Wallet Standard wallet for Solana. An interface, like
 * `KitNamespaceMembersMap`, so a later adapter adds its own by module
 * augmentation. */
export interface KitWalletMap {
  eip155: Connector
  solana: SolanaStandardWallet
}

export type KitWallet<NS extends KitNamespace> = KitWalletMap[NS]

/**
 * `connect` parameters, per namespace. Both external-wallet namespaces take
 * a wallet from the adapter's `wallets`. Omitted, the kit's sign-up flow
 * opens instead and the promise follows it: resolved once that namespace
 * connects, rejected with `AuthFlowDismissedError` when the user closes it.
 * The host must render `ConnectWallet` for that.
 */
export type KitConnectParams<NS extends KitNamespace> = {
  wallet?: KitWallet<NS>
}

/** A connect addressed to a namespace, for the combined view. */
export type KitConnectRequest = {
  [NS in KitNamespace]: { namespace: NS } & KitConnectParams<NS>
}[KitNamespace]

export type KitDisconnectParams = {
  /** Disconnect one side and keep the other. Omitted, both go. */
  namespace?: KitNamespace
}

/** One namespace's connection, as the host reads it. */
export type KitAccount = {
  status: KitAccountStatus
  isConnected: boolean
  /** A silent restore after a reload is in flight: nothing is connected
   * yet, but nothing has been decided either. Hold any "signed out"
   * redirect while this is true. For Solana it covers the whole restore,
   * from the first render through loading the WalletConnect provider to
   * the silent connect, and clears on any outcome; with nothing saved it
   * clears after the first render. True on the server and the first client
   * render alike, like wagmi's `reconnecting` under `ssr: true`, so markup
   * driven by it hydrates cleanly. */
  isReconnecting: boolean
  /** Checksummed hex (EVM) or base58 (Solana); undefined while disconnected. */
  address: string | undefined
  /** Name, icon and source of the wallet behind the connection. */
  walletInfo: WalletInfo | undefined
}

/**
 * The members every namespace has, with the namespace's own implementation
 * and parameter types behind them.
 */
export type KitAdapterCore<NS extends KitNamespace> = KitAccount & {
  namespace: NS
  /** Installed wallets the host can offer. Live; empty during server
   * rendering. */
  wallets: readonly KitWallet<NS>[]
  /** Whether a WalletConnect door is configured for this namespace
   * (`zeroDevWalletConnect` on the wagmi config; `solana: true` for the
   * Solana side). */
  walletConnect: boolean
  connect: (params?: KitConnectParams<NS>) => Promise<void>
  /** Disconnect this namespace and keep the other. For EVM, a wallet that
   * also serves the Solana slot is detached at wagmi's state level rather
   * than asked to revoke, which such wallets apply to the whole site. */
  disconnect: () => Promise<void>
}

/** The Solana adapter beyond the core: the app's network, signing, and the
 * connection behind it. */
export type SolanaAdapterMembers = SolanaSigning & {
  /** The cluster the app is on: what signing calls target unless told
   * otherwise. App-side state, as AppKit's active network is; a wallet is
   * not switched, and a connected account that does not list this chain
   * makes signing calls reject. Starts at the host's `defaultChain`. Not
   * persisted: a host with a saved preference calls `switchChain` on mount. */
  chain: SolanaChain
  /** The current cluster's network object: its name and `rpcUrl`, for the
   * host's own client. */
  network: SolanaNetwork
  /** The clusters the host declared (`solanaAdapter({ networks })`). */
  networks: readonly SolanaNetwork[]
  /** Make `chain` current. Throws for a chain the host did not declare. */
  switchChain: (chain: SolanaChain) => void
  /** The connected wallet, account, public key and chains, for anything the
   * signing members do not cover: a `@solana/kit` signer, or a library that
   * takes a Wallet Standard wallet (LiFi's `getWallet`). `null` while
   * disconnected. Read it; to end the session go through `disconnect`, so
   * the kit's state follows (a disconnect called on the wallet itself does
   * reach the kit through the wallet's change event, but only for wallets
   * that emit one). */
  connection: SolanaConnection | null
}

/**
 * What each namespace adds beyond the core. Solana carries its signing,
 * since the kit owns that side end to end; EVM adds nothing, because wagmi
 * is already the host's signing layer there (`useSignMessage`,
 * `useSendTransaction`, `useAccount().connector` for the raw provider), as
 * it is under AppKit's wagmi adapter. An interface, so a later adapter can
 * add its namespace by module augmentation.
 */
export interface KitNamespaceMembersMap {
  eip155: unknown
  solana: SolanaAdapterMembers
}

export type KitNamespaceMembers<NS extends KitNamespace> =
  KitNamespaceMembersMap[NS]

/**
 * One namespace behind one interface: the shared core plus what the
 * namespace adds. Hosts generic over namespaces read the core; `kit.solana`
 * also signs.
 */
// Distributive on purpose: `KitAdapter<KitNamespace>` is the union of the
// per-namespace adapters, which is what a namespace held in a variable
// resolves to at runtime, not one adapter with every namespace's members.
export type KitAdapter<NS extends KitNamespace> = NS extends KitNamespace
  ? KitAdapterCore<NS> & KitNamespaceMembers<NS>
  : never

/**
 * Every namespace side by side, plus the cross-namespace actions. `eip155`
 * is always there; every other namespace is there when its adapter is
 * registered on `zeroDevWallet({ adapters })`, which the Solana adapter is
 * by default. The type lists every namespace the build knows of; a host
 * that unregisters one reads `undefined` for it at runtime.
 */
export type ZeroDevWalletKit = {
  [NS in KitNamespace]: KitAdapter<NS>
} & {
  /** Any namespace is connected. */
  isConnected: boolean
  /** Any namespace is restoring a session after a reload. */
  isReconnecting: boolean
  connect: (params: KitConnectRequest) => Promise<void>
  disconnect: (params?: KitDisconnectParams) => Promise<void>
}

export type ZeroDevWalletKitOptions = {
  /** Restore the registered adapters' sessions after a reload, the way
   * wagmi's `reconnectOnMount` restores the EVM one. Default `true`; set
   * `false` in a host that offers none of them. */
  reconnectOnMount?: boolean
}
