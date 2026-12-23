import { type UseQueryResult, useQuery } from '@tanstack/react-query'
import { useStore } from 'zustand'
import { useKitStore } from '../../shared/hooks/useKitStore'
import { formatSol, getSolBalance, type SolanaRpcError } from '../rpc'
import type { SolanaStoreSlice } from '../solanaStoreSlice'
import { useSolanaRpc } from './useSolanaRpc'

export type SolanaBalance = {
  lamports: bigint
  /** `lamports` as a decimal SOL string, exact. */
  sol: string
}

export type UseSolanaBalanceOptions = {
  /** The account to read; defaults to the connected Solana account. */
  address?: string | undefined
  /** Set `false` to hold the request. */
  enabled?: boolean | undefined
  /** Poll every this many milliseconds; off by default, since the preset
   * endpoints are public and rate-limited. */
  refetchInterval?: number | false | undefined
}

/**
 * The SOL balance of an account on the app's current cluster, through
 * TanStack Query (the kit's peer, as wagmi's hooks use it): `data`,
 * `isLoading`, `error`, `refetch`. Disabled, with no request, while nothing
 * gives it an address or the cluster has no `rpcUrl`. The query is keyed on
 * the endpoint and the address, so a `switchChain` refetches.
 */
export function useSolanaBalance({
  address,
  enabled = true,
  refetchInterval = false,
}: UseSolanaBalanceOptions = {}): UseQueryResult<
  SolanaBalance,
  SolanaRpcError
> {
  const store = useKitStore()
  const connected = useStore(
    store,
    (s) => (s as Partial<SolanaStoreSlice>).solana?.connection?.address,
  )
  const rpc = useSolanaRpc()
  const target = address ?? connected
  const url = rpc?.url
  return useQuery<SolanaBalance, SolanaRpcError>({
    queryKey: ['zerodev-solana-balance', url, target],
    enabled: enabled && !!url && !!target,
    refetchInterval,
    retry: false,
    queryFn: async ({ signal }) => {
      // `enabled` guards both; the checks keep the types honest.
      if (!url || !target) throw new Error('No Solana RPC or address')
      const lamports = await getSolBalance(url, target, { signal })
      return { lamports, sol: formatSol(lamports) }
    },
  })
}
