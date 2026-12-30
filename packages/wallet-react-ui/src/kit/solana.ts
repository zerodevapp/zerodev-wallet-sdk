/**
 * The Solana adapter: the kit's own slot (`solanaStoreSlice`) underneath,
 * written to the chain adapter contract (`adapter.ts`). Coupled to the EVM
 * adapter on purpose (see `shared.ts`): connecting must keep wagmi from
 * adopting the same wallet's EVM side, and disconnecting ends that side when
 * nothing else is connected through it.
 */
import { connect as wagmiConnect } from '@wagmi/core'
import { useMemo } from 'react'
import { useStore } from 'zustand'
import { AuthFlowDismissedError } from '../auth/utils/isCancellationError.js'
import {
  revokeDormantEvmSide,
  withoutEvmAdoption,
} from '../solana/evmAdoptionGuard.js'
import { useSolanaAutoReconnect } from '../solana/hooks/useSolanaAutoReconnect.js'
import { useSolanaWalletConnect } from '../solana/hooks/useSolanaWalletConnect.js'
import { useSolanaWallets } from '../solana/hooks/useSolanaWallets.js'
import {
  resolveSolanaNetworks,
  type SolanaNetwork,
  type SolanaNetworksConfig,
} from '../solana/networks.js'
import { buildSolanaSigning } from '../solana/signing.js'
import {
  createSolanaStoreSlice,
  type SolanaStoreSlice,
} from '../solana/solanaStoreSlice.js'
import type { SolanaConnection, SolanaStandardWallet } from '../solana/types.js'
import { solanaWalletInfo } from '../solana/walletInfo.js'
import {
  createAdapterPlugin,
  type KitAdapterDefinition,
  type KitAdapterPlugin,
} from './adapter.js'
import {
  type AdapterContext,
  endCompletedAuthFlow,
  type KitStore,
  kitConnectorOf,
} from './shared.js'
import type { KitConnectParams, SolanaAdapterMembers } from './types.js'

/**
 * Open the kit's sign-up flow and wait for it to connect a Solana wallet.
 * Resolves on the connection, rejects with `AuthFlowDismissedError` when the
 * flow closes without one.
 *
 * The flow can also end at `authenticated`: the host's sheet may carry
 * passkey, Google or email units beside the Solana ones, and the user may
 * pick one of those instead. That login is the user's choice, so it is
 * completed here (the kit connector's connect, which the sheet would
 * normally have been opened under), best effort; the Solana request then
 * settles as dismissed, like an EVM request that ended in a Solana
 * connection.
 */
function openSolanaSignUp({ store, config }: AdapterContext): Promise<void> {
  endCompletedAuthFlow(store)
  const auth = store.getState().auth
  if (auth.step !== null) {
    return Promise.reject(new Error('Auth flow already in progress'))
  }
  auth.goToStep('sign-up')
  const isConnected = () => store.getState().solana.connection !== null
  const completeLogin = async () => {
    try {
      await wagmiConnect(config, { connector: kitConnectorOf(config) })
    } catch {
      // The session exists, so a failure here is rare; a reload's reconnect
      // picks it up. The Solana request still settles below.
    }
  }
  return new Promise<void>((resolve, reject) => {
    const settle = (ok: boolean) => {
      unsubConnection()
      unsubStep()
      if (ok) resolve()
      else reject(new AuthFlowDismissedError())
    }
    const unsubConnection = store.subscribe(
      (s) => s.solana.connection,
      (connection) => {
        if (connection) settle(true)
      },
    )
    const unsubStep = store.subscribe(
      (s) => s.auth.step,
      (step) => {
        if (step === null) settle(isConnected())
        else if (step === 'authenticated') {
          completeLogin().finally(() => settle(isConnected()))
        }
      },
    )
  })
}

/**
 * Solana only: keep wagmi from adopting the wallet's EVM side. That can
 * only happen for an installed (Wallet Standard) wallet; a WalletConnect
 * session has no injected provider for wagmi to adopt, and guarding it
 * would shim an unrelated extension that happens to share its name.
 */
async function connectSolanaWallet(
  { store, config }: AdapterContext,
  wallet: SolanaStandardWallet,
) {
  const connect = () => store.getState().solana.connect(wallet)
  if (wallet.source === 'walletconnect') {
    await connect()
    return
  }
  await withoutEvmAdoption(config, wallet, connect)
}

export function connectSolana(
  ctx: AdapterContext,
  { wallet }: KitConnectParams<'solana'> = {},
): Promise<void> {
  return wallet ? connectSolanaWallet(ctx, wallet) : openSolanaSignUp(ctx)
}

/**
 * Disconnect the Solana slot. A multichain wallet also granted its EVM side
 * in the Solana prompt; if nothing connected through that side it goes too,
 * or wagmi's reload reconnect would bring the user back as EVM.
 */
export async function disconnectSolana({
  store,
  config,
}: AdapterContext): Promise<void> {
  // The dormant EVM side exists only for an installed wallet; a
  // WalletConnect session named like an extension must not revoke it.
  const connection = store.getState().solana.connection
  const dormantWallet =
    connection?.source === 'standard' ? connection.wallet : undefined
  await store.getState().solana.disconnect()
  if (dormantWallet) await revokeDormantEvmSide(config, dormantWallet)
}

/**
 * What the Solana adapter adds to the shared core: the app's network and
 * the signing members, bound to the connection and the chain alone, so the
 * methods keep their identity across status, wallet-list and wallet-info
 * changes, and a host can hang an effect or a callback off them.
 */
function useSolanaMembers(
  { store }: AdapterContext,
  connection: SolanaConnection | null,
): SolanaAdapterMembers {
  const chain = useStore(store, (s) => s.solana.chain)
  const networks = useStore(store, (s) => s.solana.networks)
  const switchChain = useStore(store, (s) => s.solana.switchChain)
  const signing = useMemo(
    () => buildSolanaSigning(connection, chain),
    [connection, chain],
  )
  return useMemo(() => {
    // The store refuses a chain outside the declared networks, so this
    // always finds one.
    const network = networks.find((n) => n.chain === chain) as SolanaNetwork
    return {
      chain,
      network,
      networks,
      switchChain,
      connection,
      ...signing,
    }
  }, [chain, networks, switchChain, connection, signing])
}

/** The Solana namespace's definition; `solanaAdapter()` registers it. */
export const solanaDefinition: KitAdapterDefinition<
  'solana',
  SolanaConnection
> = {
  namespace: 'solana',
  slice: (state) => state.solana,
  // The Solana hooks reach the store through `useKitStore` themselves, as
  // the sign-up units that share them do.
  useWallets: () => useSolanaWallets(),
  // Answered without loading the SDK: a second WalletConnect core is worth
  // starting only when a pairing or a restore needs it.
  useWalletConnect: () => useSolanaWalletConnect(false).enabled,
  useRestore: (_ctx, enabled) => useSolanaAutoReconnect(enabled),
  useMembers: useSolanaMembers,
  walletInfo: solanaWalletInfo,
  connect: connectSolana,
  disconnect: disconnectSolana,
}

/**
 * The Solana adapter, for `zeroDevWallet({ adapters })`. Registered by
 * default; pass it yourself to declare the clusters the app runs on and the
 * one signing targets (`networks`, `defaultChain`), validated here at
 * config time. Omitted config: mainnet and devnet, mainnet current.
 */
export function solanaAdapter(config?: SolanaNetworksConfig): KitAdapterPlugin {
  const networks = resolveSolanaNetworks(config)
  return createAdapterPlugin(solanaDefinition, createSolanaStoreSlice(networks))
}

/** The Solana connection, or null, whether or not the Solana adapter is
 * registered: for the EVM side's pairing rules, which must not assume it. */
export function solanaConnectionOf(store: KitStore): SolanaConnection | null {
  const state = store.getState() as Partial<SolanaStoreSlice>
  return state.solana?.connection ?? null
}
