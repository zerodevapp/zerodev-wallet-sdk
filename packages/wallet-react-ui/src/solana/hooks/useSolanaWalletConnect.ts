import { useEffect, useState } from 'react'
import { useConnectors } from 'wagmi'
import { useStore } from 'zustand'
import { isZeroDevWalletConnect } from '../../auth/utils/isZeroDevWalletConnect'
import { useKitStore } from '../../shared/hooks/useKitStore'
import { errorMessage } from '../../shared/utils/errorMessage'
import type { ZeroDevWalletConnectStamp } from '../../zeroDevWalletConnect'
import { type SolanaNetwork, walletConnectChainsOf } from '../networks'
import type { SolanaStoreSlice } from '../solanaStoreSlice'
import type { SolanaStandardWallet } from '../types'
import { getSolanaWalletConnectProvider } from '../walletconnect/provider'
import { getSolanaWalletConnectWallet } from '../walletconnect/wallet'

export type SolanaWalletConnect = {
  /** True when the wagmi config's `zeroDevWalletConnect` has `solana` on
   * and the Solana adapter is registered on `zeroDevWallet({ adapters })`:
   * the door opens into that adapter's slot. */
  enabled: boolean
  /** The WalletConnect wallet, once the SDK has loaded; null before that,
   * when disabled, or when `load` is false. Whether it holds a session is
   * `wallet.accounts`. */
  wallet: SolanaStandardWallet | null
  error: string | null
  /** Load the SDK again after `error` (a failed import or init). */
  retry: () => void
}

/**
 * The Solana-over-WalletConnect door, configured from the wagmi config's
 * `zeroDevWalletConnect({ solana: true })`. With `load`, initialises the
 * provider (restoring any persisted session) and hands back the wallet the
 * rest of the kit connects through; the provider is cached per project id,
 * so every caller gets the same wallet. Without `load`, only `enabled` is
 * answered, at no cost: a second WalletConnect core is worth starting only
 * when a pairing or a restore needs it.
 */
const NO_NETWORKS: readonly SolanaNetwork[] = []

export function useSolanaWalletConnect(load = true): SolanaWalletConnect {
  const connectors = useConnectors()
  const params = (
    connectors.find(isZeroDevWalletConnect) as
      | (ReturnType<typeof useConnectors>[number] & ZeroDevWalletConnectStamp)
      | undefined
  )?.zdWalletConnectParams
  const store = useKitStore()
  // Without the Solana adapter there is no slot for a session to land in
  // and no slice to read; the default sign-up mounts this door's sheet
  // regardless, so it has to answer "disabled" rather than throw.
  const registered = useStore(store, (s) =>
    s.adapters.some((p) => p.definition.namespace === 'solana'),
  )
  const enabled = !!params?.solana && registered
  // The proposal lists the host's declared networks; they are fixed at
  // config time, so reading them once per render is as good as a memo.
  const networks = useStore(
    store,
    (s) => (s as Partial<SolanaStoreSlice>).solana?.networks ?? NO_NETWORKS,
  )

  const [wallet, setWallet] = useState<SolanaStandardWallet | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  // biome-ignore lint/correctness/useExhaustiveDependencies: the provider is cached per project id, so the rest of `params` cannot change it; `attempt` is the retry trigger
  useEffect(() => {
    if (!enabled || !load || !params) return
    let disposed = false
    setError(null)
    getSolanaWalletConnectProvider(params)
      .then((provider) => {
        if (disposed) return
        setWallet(
          getSolanaWalletConnectWallet(provider, {
            chains: walletConnectChainsOf(networks),
          }),
        )
      })
      .catch((err) => {
        if (!disposed) setError(errorMessage(err))
      })
    return () => {
      disposed = true
    }
  }, [enabled, load, params?.projectId, attempt, networks])

  return {
    enabled,
    wallet: enabled && load ? wallet : null,
    error,
    retry: () => setAttempt((n) => n + 1),
  }
}
