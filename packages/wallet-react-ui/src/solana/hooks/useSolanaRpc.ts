import { useMemo } from 'react'
import { useStore } from 'zustand'
import { useKitStore } from '../../shared/hooks/useKitStore'
import type { SolanaNetwork } from '../networks'
import { solanaRpcRequest } from '../rpc'
import type { SolanaStoreSlice } from '../solanaStoreSlice'

export type SolanaRpc = {
  /** The app's current cluster (`kit.solana.chain`) and its network. */
  network: SolanaNetwork
  /** The endpoint requests go to: the network's `rpcUrl`. */
  url: string
  /** One JSON-RPC request to it; rejects with `SolanaRpcError`. The
   * result is what `JSON.parse` reads, so a `u64` the node sends as a
   * number is rounded past 2^53; for exact large integers use a full
   * client on `url`. */
  request: <T>(method: string, params?: readonly unknown[]) => Promise<T>
}

/**
 * The RPC endpoint for the app's current Solana cluster, with a minimal
 * request function. For a full client, hand `url` to your own library:
 * `createSolanaRpc(url)` from `@solana/kit`, or web3.js's `Connection`; the
 * kit ships neither. `null` while the Solana adapter is not registered or
 * the current network declares no `rpcUrl`.
 */
export function useSolanaRpc(): SolanaRpc | null {
  const store = useKitStore()
  const network = useStore(store, (s) => {
    const solana = (s as Partial<SolanaStoreSlice>).solana
    return solana?.networks.find((n) => n.chain === solana.chain) ?? null
  })
  return useMemo((): SolanaRpc | null => {
    const url = network?.rpcUrl
    if (!network || !url) return null
    return {
      network,
      url,
      request: (method, params = []) => solanaRpcRequest(url, method, params),
    }
  }, [network])
}
