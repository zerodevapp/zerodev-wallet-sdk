import { create } from 'zustand'
import { subscribeWithSelector } from 'zustand/middleware'
import {
  type AuthStoreSlice,
  createAuthStoreSlice,
} from './auth/authStoreSlice'
import type { EvmConnectionAtLoad } from './solana/evmAdoptionGuard'
import {
  resolveSolanaNetworks,
  type SolanaNetworksConfig,
} from './solana/networks'
import {
  createSolanaStoreSlice,
  type SolanaStoreSlice,
} from './solana/solanaStoreSlice'
import type { PendingRequest } from './types.js'

export type State = {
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
  SolanaStoreSlice

export type CreateStoreOptions = {
  solana?: SolanaNetworksConfig | undefined
}

export const createStore = ({ solana }: CreateStoreOptions = {}) =>
  create<State>()(
    subscribeWithSelector((set, get, store) => ({
      pendingRequests: [],
      userConfirmationListenerActive: false,
      evmConnectionsAtLoad: Promise.resolve(null),
      setEvmConnectionsAtLoad: (connections) =>
        set({ evmConnectionsAtLoad: connections }),
      evmPairingPreloads: 0,
      beginEvmPairingPreload: () =>
        set((state) => ({ evmPairingPreloads: state.evmPairingPreloads + 1 })),
      endEvmPairingPreload: () =>
        set((state) => ({ evmPairingPreloads: state.evmPairingPreloads - 1 })),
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
      ...createSolanaStoreSlice(resolveSolanaNetworks(solana))(set, get, store),
    })),
  )
