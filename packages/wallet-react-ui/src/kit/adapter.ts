/**
 * The chain adapter contract: what one namespace has to provide for the kit
 * to read and drive it through `useZeroDevWalletKit`. The kit is React, so
 * the contract is a bundle of hooks and actions rather than a class: the
 * hooks are called on every render of the kit hook, in a fixed order, and
 * the actions get the shared `AdapterContext`. A definition is therefore a
 * module-level constant, never built inside a component: React's rules for
 * hooks apply to the hooks it carries.
 *
 * Solana is the first adapter written to it (`kit/solana.ts`); EVM stays
 * wagmi-native, because its state lives in wagmi's store, not the kit's.
 * The per-namespace types hang off two interfaces, `KitWalletMap` for what
 * a namespace connects and `KitNamespaceMembersMap` for what it adds beyond
 * the shared core; `KitNamespace` is the keys of the latter. A third
 * namespace augments both interfaces and registers a `KitAdapterPlugin` on
 * `zeroDevWallet({ adapters })`; the store composes its slice and the kit
 * hook its adapter from that list. The contract carries only what the kit
 * reads today; what the sign-up sheet will need from an adapter (its
 * cancellation test, its rows) joins when the sheet is generalised.
 */
import { useMemo } from 'react'
import { type StateCreator, useStore } from 'zustand'
import type { WalletInfo } from '../auth/hooks/useWalletInfo.js'
import type { State } from '../store.js'
import type { AdapterContext, KitStore } from './shared.js'
import type {
  KitAccountStatus,
  KitAdapter,
  KitConnectParams,
  KitNamespace,
  KitNamespaceMembers,
  KitWallet,
} from './types.js'

/**
 * The kit-store slice a namespace owns: its connection and the restore
 * machinery around it. One connection at a time, independent of the other
 * namespaces.
 */
export type AdapterConnectionSlice<Wallet, Connection, RestoreOutcome> = {
  status: KitAccountStatus
  /** The connected wallet, or null. */
  connection: Connection | null
  /** True once a restore attempt has run to an end this page load, in any
   * outcome: connected, refused, nothing stored, wallet absent, or a door
   * that failed to open. Until then a saved session may still come back,
   * and `useAdapter` reports the slot as reconnecting. */
  restoreSettled: boolean
  /** Mark the restore as over without an attempt (the saved wallet cannot
   * be reached, for example its door is not configured). */
  settleRestore: () => void
  /**
   * Connect a wallet. Prompts it unless `silent` is set, in which case the
   * wallet returns only already-authorised accounts (used to restore after
   * a reload). Replaces any existing connection. An aborted `signal` ends
   * the attempt at once with a rejection (`AbortError`), without waiting
   * for the wallet: the status settles, and the answer the wallet gives
   * later is treated as stale, so the session it made is ended and nothing
   * is committed or stored.
   */
  connect: (
    wallet: Wallet,
    options?: { silent?: boolean; signal?: AbortSignal },
  ) => Promise<Connection>
  disconnect: () => Promise<void>
  /**
   * Silently reconnect the wallet used last time, if it is among `wallets`.
   * No-op when nothing was stored, the wallet is absent, or already
   * connected. Errors are swallowed: a failed restore is just "not
   * connected". Settles the restore itself except when the saved wallet is
   * absent, which the caller settles after giving it time to announce.
   */
  restore: (wallets: readonly Wallet[]) => Promise<RestoreOutcome>
}

export type KitAdapterDefinition<
  NS extends KitNamespace,
  Connection extends { address: string },
> = {
  namespace: NS
  /** This namespace's slice of the kit store. */
  slice: (
    state: State,
  ) => AdapterConnectionSlice<KitWallet<NS>, Connection, unknown>
  /** Installed wallets the host can offer. Live; empty during server
   * rendering. */
  useWallets: (ctx: AdapterContext) => readonly KitWallet<NS>[]
  /** Whether a WalletConnect door is configured for this namespace. */
  useWalletConnect: (ctx: AdapterContext) => boolean
  /** Mount the silent restore after a reload. With `enabled` false, leave
   * the slot alone; the hook stays mounted either way. The context carries
   * the store the slice lives in, so an adapter outside the kit can reach
   * its own `restore` and `settleRestore`. */
  useRestore: (ctx: AdapterContext, enabled: boolean) => void
  /** What the namespace adds to the shared core (`KitNamespaceMembersMap`),
   * for the current connection. */
  useMembers: (
    ctx: AdapterContext,
    connection: Connection | null,
  ) => KitNamespaceMembers<NS>
  /** Name, icon and source of the wallet behind a connection. */
  walletInfo: (connection: Connection) => WalletInfo
  /** Connect a wallet from `useWallets`, or open the kit's sign-up flow
   * without one. */
  connect: (ctx: AdapterContext, params?: KitConnectParams<NS>) => Promise<void>
  /** Disconnect this namespace and keep the others. */
  disconnect: (ctx: AdapterContext) => Promise<void>
}

/**
 * A definition of any namespace, as the registry holds them. The registry is
 * heterogeneous, and a definition's functions take its own connection type,
 * so a concrete definition is widened to this at registration
 * (`KitAdapterPlugin` factories do it); `useAdapter` reads it back through
 * `KitAdapter<NS>`.
 */
export type AnyKitAdapterDefinition = KitAdapterDefinition<
  KitNamespace,
  { address: string }
>

/**
 * What a host registers: the namespace's definition, and the slice it adds
 * to the kit store, created with the store's `set`/`get`. Built by a
 * factory such as `solanaAdapter()`, which takes the namespace's config.
 */
export type KitAdapterPlugin = {
  definition: AnyKitAdapterDefinition
  createSlice: StateCreator<State, [], [], object>
}

/**
 * Pair a definition with the slice it adds to the kit store, as a plugin
 * for `zeroDevWallet({ adapters })`. Does the widening the heterogeneous
 * registry needs, so an adapter is written against its own connection type
 * and never casts. `createSlice` must return the slice under the
 * definition's namespace key; `createStore` checks that it did.
 */
export function createAdapterPlugin<
  NS extends KitNamespace,
  Connection extends { address: string },
>(
  definition: KitAdapterDefinition<NS, Connection>,
  createSlice: StateCreator<State, [], [], object>,
): KitAdapterPlugin {
  return {
    definition: definition as unknown as AnyKitAdapterDefinition,
    createSlice,
  }
}

/** The error for a namespace no registered adapter serves. */
export function unregisteredAdapterError(namespace: KitNamespace): Error {
  return new Error(
    `No adapter is registered for the ${namespace} namespace; register one on zeroDevWallet({ adapters })`,
  )
}

/** The registered plugin for `namespace`, or `unregisteredAdapterError`. */
export function pluginFor(
  adapters: readonly KitAdapterPlugin[],
  namespace: KitNamespace,
): KitAdapterPlugin {
  const plugin = adapters.find((p) => p.definition.namespace === namespace)
  if (!plugin) throw unregisteredAdapterError(namespace)
  return plugin
}

/**
 * Refuse a registry the kit cannot compose: a namespace registered twice
 * (the later slice and adapter would silently replace the earlier), or an
 * adapter claiming `eip155`, which wagmi provides.
 */
export function validateAdapters(adapters: readonly KitAdapterPlugin[]): void {
  const seen = new Set<KitNamespace>()
  for (const { definition } of adapters) {
    const ns = definition.namespace
    if (ns === 'eip155') {
      throw new Error(
        "zeroDevWallet: the eip155 namespace is wagmi's and cannot be registered as an adapter",
      )
    }
    if (seen.has(ns)) {
      throw new Error(
        `zeroDevWallet: the ${ns} namespace is registered twice in \`adapters\``,
      )
    }
    seen.add(ns)
  }
}

/** Whether any registered adapter holds a connection: what the EVM side
 * asks before a disconnect that would revoke a shared wallet's permission. */
export function anyAdapterConnected(store: KitStore): boolean {
  const state = store.getState()
  return state.adapters.some(
    (p) => p.definition.slice(state).connection !== null,
  )
}

/**
 * One namespace as the host reads it, built from its definition. Runs on
 * every render of the kit hook. With `restore`, mounts the silent reconnect
 * after a reload and reports the window before it has tried as
 * `reconnecting`.
 */
export function useAdapter<
  NS extends KitNamespace,
  Connection extends { address: string },
>(
  definition: KitAdapterDefinition<NS, Connection>,
  ctx: AdapterContext,
  { restore }: { restore: boolean },
): KitAdapter<NS> {
  const { store } = ctx
  const { slice } = definition
  const sliceStatus = useStore(store, (s) => slice(s).status)
  const connection = useStore(store, (s) => slice(s).connection)
  const restoreSettled = useStore(store, (s) => slice(s).restoreSettled)
  const wallets = definition.useWallets(ctx)
  const walletConnect = definition.useWalletConnect(ctx)
  definition.useRestore(ctx, restore)
  const members = definition.useMembers(ctx, connection)
  // Memoised so the identity is reference-stable across renders: hosts put
  // `walletInfo` in effect deps.
  const walletInfo = useMemo(
    () => (connection ? definition.walletInfo(connection) : undefined),
    [connection, definition],
  )

  // Until the restore has run once, the slot reads `disconnected` whether
  // or not a session is saved (the wallet may still be registering, a
  // WalletConnect provider loading). Report that window as reconnecting
  // without looking at storage: the server cannot read it, and a check here
  // would make the first client render disagree with the server's. The
  // restore settles it on its first run, so with nothing saved the window
  // is one render, the same as wagmi's `reconnecting` under `ssr: true`.
  const restorePending =
    restore && !restoreSettled && sliceStatus === 'disconnected'
  const status: KitAccountStatus = restorePending ? 'reconnecting' : sliceStatus

  return useMemo(
    () =>
      ({
        // The namespace's own members first, the core after, so a definition
        // cannot shadow `status` or `connect` by accident. `unknown` for a
        // namespace that adds nothing; an object otherwise.
        ...(members as object),
        namespace: definition.namespace,
        status,
        isConnected: status === 'connected' && connection !== null,
        isReconnecting: status === 'reconnecting',
        address: connection?.address,
        walletInfo,
        wallets,
        walletConnect,
        connect: (params?: KitConnectParams<NS>) =>
          definition.connect(ctx, params),
        disconnect: () => definition.disconnect(ctx),
      }) as KitAdapter<NS>,
    [
      definition,
      status,
      connection,
      walletInfo,
      wallets,
      walletConnect,
      ctx,
      members,
    ],
  )
}
