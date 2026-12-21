/**
 * The EVM adapter: wagmi underneath, with the rules a Solana slot beside it
 * imposes. Coupled to the Solana adapter on purpose (see `shared.ts`): a
 * disconnect has to know whether the same wallet also serves Solana.
 */
import {
  connect as wagmiConnect,
  disconnect as wagmiDisconnect,
  reconnect as wagmiReconnect,
} from '@wagmi/core'
import { useEffect, useMemo } from 'react'
import { type Connector, useAccount, useConnectors } from 'wagmi'
import { useStore } from 'zustand'
import { useWalletInfo } from '../auth/hooks/useWalletInfo.js'
import { AuthFlowDismissedError } from '../auth/utils/isCancellationError.js'
import { isZeroDevWalletConnect } from '../auth/utils/isZeroDevWalletConnect.js'
import {
  allowEvmConnection,
  detachEvmConnection,
  isInstalledEvmConnector,
  isSameWallet,
} from '../solana/evmAdoptionGuard.js'
import { anyAdapterConnected } from './adapter.js'
import {
  type AdapterContext,
  endCompletedAuthFlow,
  kitConnectorOf,
} from './shared.js'
import { solanaConnectionOf } from './solana.js'
import type { KitAccountStatus, KitAdapter, KitConnectParams } from './types.js'

/**
 * Open the kit's sign-up flow for an EVM login. The kit connector's connect()
 * opens the flow and resolves once the embedded wallet is authenticated. An
 * external EVM wallet picked inside that flow connects through its own
 * connector and closes the flow, which the kit connector reports as a
 * dismissal; an EVM connection is there all the same, so that is a success.
 */
async function openEvmSignUp({ store, config }: AdapterContext) {
  endCompletedAuthFlow(store)
  try {
    await wagmiConnect(config, { connector: kitConnectorOf(config) })
  } catch (err) {
    if (
      err instanceof AuthFlowDismissedError &&
      config.state.status === 'connected'
    ) {
      return
    }
    throw err
  }
}

/**
 * Connect an installed EVM wallet.
 *
 * With nothing connected yet, try wagmi's reconnect path first: a
 * multichain wallet that already authorised this site on the Solana side
 * also holds EVM accounts for it, and reconnect reads those silently where
 * an explicit connect would prompt again. That path is startup code,
 * though: on success it replaces the whole connection map with the one
 * wallet, and when every candidate declines it wipes the map and reports
 * disconnected. So with a connection already present, go straight to
 * wagmi's connect, which prompts but leaves existing connections alone on
 * failure. A wallet that is already current has nothing to do, and connect
 * would throw for it rather than prompt.
 */
async function connectEvmWallet({ config }: AdapterContext, wallet: Connector) {
  if (config.state.current === wallet.uid) return
  // A Solana connect through the same wallet moments ago may still be
  // guarding against adoption; this connection is asked for.
  const release = allowEvmConnection(config, wallet)
  try {
    await config.storage?.removeItem(`${wallet.id}.disconnected`)
    if (config.state.connections.size === 0) {
      const silent = await wagmiReconnect(config, { connectors: [wallet] })
      if (silent.length > 0) return
    }
    await wagmiConnect(config, { connector: wallet })
  } finally {
    release()
  }
}

export async function connectEvm(
  ctx: AdapterContext,
  { wallet }: KitConnectParams<'eip155'> = {},
): Promise<void> {
  // Counted so the adapter reports this connect as `connecting` even while
  // a preloaded pairing is pending beside it (see `useEip155Adapter`).
  const { beginEvmConnect, endEvmConnect } = ctx.store.getState()
  beginEvmConnect()
  try {
    await (wallet ? connectEvmWallet(ctx, wallet) : openEvmSignUp(ctx))
  } finally {
    endEvmConnect()
  }
}

/**
 * Disconnect every EVM connection. With `keepSolana`, a connector that
 * serves the Solana slot too is detached at wagmi's state level instead of
 * disconnected: wagmi's own disconnect sends the wallet a permission revoke
 * that MetaMask applies to the whole site, Solana included.
 */
export async function disconnectEvm(
  { store, config }: AdapterContext,
  keepSolana: boolean,
): Promise<void> {
  // Only an installed (Wallet Standard) Solana wallet and an installed EVM
  // connector (`isInstalledEvmConnector`) can share a browser extension; a
  // WalletConnect or SDK session named like one (Phantom on a phone) has
  // nothing to do with the Phantom extension and gets its own disconnect.
  const solanaConnection = solanaConnectionOf(store)
  const solanaWallet =
    keepSolana && solanaConnection?.source === 'standard'
      ? solanaConnection.wallet
      : undefined
  // Every connection is attempted even when one fails (a wallet that
  // refuses, a relay that is down): stopping at the first would leave the
  // later ones up after a disconnect the host asked for. The first failure
  // is reported once the loop has run.
  let failure: { error: unknown } | undefined
  for (const { connector } of [...config.state.connections.values()]) {
    try {
      if (
        solanaWallet &&
        isInstalledEvmConnector(connector) &&
        isSameWallet(connector, solanaWallet)
      ) {
        await detachEvmConnection(config, connector.uid)
      } else {
        await wagmiDisconnect(config, { connector })
      }
    } catch (error) {
      failure ??= { error }
    }
  }
  if (failure) throw failure.error
}

/** The EVM side as the host reads it. Runs on every render of the kit hook. */
export function useEip155Adapter(ctx: AdapterContext): KitAdapter<'eip155'> {
  const { store, config } = ctx
  const evm = useAccount()
  const connectors = useConnectors()
  const { walletInfo } = useWalletInfo('eip155')
  // wagmi 3 reports `connecting` the moment any connector starts a connect,
  // even beside a current connection: the sign-up sheet preloads its
  // WalletConnect pairing, so opening it to add a wallet would read as a
  // lost session. A current connection (wagmi still reports its address)
  // is connected as far as the host is concerned.
  const connected =
    evm.status === 'connected' ||
    (evm.status === 'connecting' && evm.address !== undefined)
  // With nothing connected, that preload is still `connecting` to wagmi
  // until a scan or the proposal's expiry, minutes after the sheet closed
  // (a Solana-only login closes it too), and nothing can end it sooner: the
  // provider's pairing abort is a no-op and the proposal settles on expiry
  // or a wallet's answer only. Once the sheet is closed, with no connect
  // the kit started still open (`evmConnects`) and none seen starting
  // elsewhere (`evmConnectObserved`), a pending preload is the only thing
  // wagmi can be waiting on, and nobody asked for it: disconnected. Open,
  // the sheet may be showing that QR, and wagmi's word stands.
  // `authenticated` is closed too: the flow's terminal step renders
  // nothing.
  const preloadOnly = useStore(
    store,
    (s) =>
      s.evmPairingPreloads > 0 &&
      (s.auth.step === null || s.auth.step === 'authenticated') &&
      s.evmConnects === 0 &&
      !s.evmConnectObserved,
  )
  // wagmi keeps one status for every connector and no list of the connects
  // pending; it does announce each one's start, on its connector, as a
  // `connecting` message, and an end only as the status moving on. So a
  // connect the kit did not start (the host calling wagmi's `connect` on a
  // wallet of its own, beside a stale preload) is noted when it starts and
  // forgotten once the status leaves `connecting`. The preload's own start
  // is left out: it arrives on the WalletConnect connector while a preload
  // is pending.
  useEffect(() => {
    const listeners = connectors.map((connector) => {
      const onMessage = ({ type }: { type: string }) => {
        if (type !== 'connecting') return
        const state = store.getState()
        if (isZeroDevWalletConnect(connector) && state.evmPairingPreloads > 0)
          return
        state.setEvmConnectObserved(true)
      }
      connector.emitter.on('message', onMessage)
      return () => connector.emitter.off('message', onMessage)
    })
    const unsubscribe = config.subscribe(
      (s) => s.status,
      (status) => {
        if (status !== 'connecting')
          store.getState().setEvmConnectObserved(false)
      },
    )
    return () => {
      for (const off of listeners) off()
      unsubscribe()
    }
  }, [connectors, config, store])
  const status: KitAccountStatus = connected
    ? 'connected'
    : evm.status === 'connecting' && preloadOnly
      ? 'disconnected'
      : evm.status
  return useMemo(
    () => ({
      namespace: 'eip155',
      status,
      isConnected: connected,
      isReconnecting: evm.status === 'reconnecting',
      address: evm.address,
      walletInfo,
      // Only an EIP-6963 announcement proves a live extension: the generic
      // `injected()` connector and the kit's own embedded wallet (also type
      // "injected") exist regardless of installation.
      wallets: connectors.filter(
        (c) =>
          c.type === 'injected' &&
          c.id !== 'injected' &&
          c.id !== 'zerodev-wallet',
      ),
      walletConnect: connectors.some(isZeroDevWalletConnect),
      connect: (params) => connectEvm({ store, config }, params),
      // Keep the other namespaces when one is connected through the same
      // wallet.
      disconnect: () =>
        disconnectEvm({ store, config }, anyAdapterConnected(store)),
    }),
    [
      connected,
      status,
      evm.status,
      evm.address,
      walletInfo,
      connectors,
      store,
      config,
    ],
  )
}
