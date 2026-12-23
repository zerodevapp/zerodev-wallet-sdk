import { create } from 'zustand'
import { subscribeWithSelector } from 'zustand/middleware'
import {
  type AuthStoreSlice,
  createAuthStoreSlice,
} from './auth/authStoreSlice'
import { type KitAdapterPlugin, validateAdapters } from './kit/adapter'
import { solanaAdapter } from './kit/solana'
import type { EvmConnectionAtLoad } from './solana/evmAdoptionGuard'
import type { SolanaStoreSlice } from './solana/solanaStoreSlice'
import type { PendingRequest } from './types.js'

export type State = {
  /** The chain adapters this kit was configured with, in registration
   * order. Each contributed its slice below; `useZeroDevWalletKit` builds
   * an adapter per entry. Fixed for the life of the store. */
  adapters: readonly KitAdapterPlugin[]
  pendingRequests: PendingRequest[]
  userConfirmationListenerActive: boolean
  /** The EVM connections wagmi had persisted when the page loaded, taken by
   * the kit connector before wagmi's config creation overwrites the record
   * (see `readEvmConnectionsAtLoad`). Null until a connector sets it. */
  evmConnectionsAtLoad: Promise<readonly EvmConnectionAtLoad[] | null>
  setEvmConnectionsAtLoad: (
    connections: Promise<readonly EvmConnectionAtLoad[] | null>,
  ) => void
  /** WalletConnect pairings the sign-up sheet preloaded (so a QR is ready
   * the moment it is asked for) that have not settled yet. wagmi reports a
   * pending connect as `connecting` whoever started it; the EVM adapter
   * reads this to tell a preload nobody is looking at from a connect the
   * host or the user asked for. See `useWalletConnectPairing`. */
  evmPairingPreloads: number
  beginEvmPairingPreload: () => void
  endEvmPairingPreload: () => void
  /** EVM connects the kit started and that are still open: its own
   * (`useZeroDevWalletKit`'s `connect`), a sign-up wallet row's
   * (`WalletConnecting`) and the kit connector's (`zeroDevWallet`, the
   * sign-up flow it opens included), so the adapter keeps reporting
   * `connecting` for them while a preload is pending beside them. */
  evmConnects: number
  beginEvmConnect: () => void
  endEvmConnect: () => void
  /** A connect the kit did not start, seen starting: the host calling
   * wagmi's `connect` on a wallet of its own. wagmi announces a connect's
   * start on the connector (a `connecting` message) but never its end, so
   * this holds until wagmi's status leaves `connecting`, which is where
   * every connect ends. See `useEip155Adapter`. */
  evmConnectObserved: boolean
  setEvmConnectObserved: (observed: boolean) => void
  addPendingRequest: (request: PendingRequest) => void
  removePendingRequest: (id: string) => void
  clearPendingRequests: () => void
  setUserConfirmationListenerActive: (active: boolean) => void
} & AuthStoreSlice &
  KitAdapterSlices

/**
 * Each registered adapter's slice of the store, keyed by namespace. An
 * interface, so a third adapter adds its slice by module augmentation, as
 * it adds its wallet and members types. Typed statically for the adapters
 * the build knows of; present at runtime when that adapter is registered,
 * which the Solana one is by default.
 */
export interface KitAdapterSlices {
  solana: SolanaStoreSlice['solana']
}

export type CreateStoreOptions = {
  /** The chain adapters to compose the kit from. Omitted, the Solana
   * adapter with its default networks. */
  adapters?: readonly KitAdapterPlugin[] | undefined
}

export const createStore = ({
  adapters: registered = [solanaAdapter()],
}: CreateStoreOptions = {}) => {
  // A frozen copy: the registry must not change under a store whose slices
  // and hook count were built from it.
  const adapters = Object.freeze([...registered])
  validateAdapters(adapters)
  return create<State>()(
    subscribeWithSelector((set, get, store) => {
      const core: Omit<State, keyof KitAdapterSlices> = {
        adapters,
        pendingRequests: [],
        userConfirmationListenerActive: false,
        evmConnectionsAtLoad: Promise.resolve(null),
        setEvmConnectionsAtLoad: (connections) =>
          set({ evmConnectionsAtLoad: connections }),
        evmPairingPreloads: 0,
        beginEvmPairingPreload: () =>
          set((state) => ({
            evmPairingPreloads: state.evmPairingPreloads + 1,
          })),
        endEvmPairingPreload: () =>
          set((state) => ({
            evmPairingPreloads: state.evmPairingPreloads - 1,
          })),
        evmConnects: 0,
        beginEvmConnect: () =>
          set((state) => ({ evmConnects: state.evmConnects + 1 })),
        endEvmConnect: () =>
          set((state) => ({ evmConnects: state.evmConnects - 1 })),
        evmConnectObserved: false,
        // Every mounted kit hook reports the same start and the same end;
        // only the first write changes anything.
        setEvmConnectObserved: (observed) =>
          set((state) =>
            state.evmConnectObserved === observed
              ? state
              : { evmConnectObserved: observed },
          ),
        addPendingRequest: (request) =>
          set((state) => ({
            pendingRequests: [...state.pendingRequests, request],
          })),
        removePendingRequest: (id) =>
          set((state) => ({
            pendingRequests: state.pendingRequests.filter((r) => r.id !== id),
          })),
        clearPendingRequests: () => set({ pendingRequests: [] }),
        setUserConfirmationListenerActive: (active) =>
          set({ userConfirmationListenerActive: active }),

        ...createAuthStoreSlice(set, get, store),
      }
      // Each plugin contributes exactly its namespace's key: a slice under
      // another name would leave its adapter reading `undefined` on every
      // render, and one under a core key (`auth`, `pendingRequests`) would
      // replace the kit's own state.
      const slices = adapters.map((plugin) => {
        const ns = plugin.definition.namespace
        if (ns in core) {
          throw new Error(
            `zeroDevWallet: the ${ns} namespace is a core part of the kit store and cannot be an adapter`,
          )
        }
        const slice = plugin.createSlice(set, get, store)
        const keys = Object.keys(slice)
        if (keys.length !== 1 || keys[0] !== ns) {
          throw new Error(
            `zeroDevWallet: the ${ns} adapter's createSlice must produce exactly one key, its namespace, but produced ${keys.length ? keys.join(', ') : 'none'}`,
          )
        }
        return slice
      })
      return Object.assign(core, ...slices) as State
    }),
  )
}
