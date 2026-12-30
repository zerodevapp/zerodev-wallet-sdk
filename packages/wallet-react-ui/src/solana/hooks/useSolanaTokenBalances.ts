import { type UseQueryResult, useQuery } from '@tanstack/react-query'
import { useStore } from 'zustand'
import { useKitStore } from '../../shared/hooks/useKitStore'
import {
  getTokenBalances,
  type SolanaRpcError,
  type SolanaTokenBalance,
} from '../rpc'
import type { SolanaStoreSlice } from '../solanaStoreSlice'
import type { UseSolanaBalanceOptions } from './useSolanaBalance'
import { useSolanaRpc } from './useSolanaRpc'

/**
 * Every token balance an account holds on the app's current cluster, under
 * the Token and Token-2022 programs, through TanStack Query like
 * `useSolanaBalance`. Mint metadata (symbol, name, logo) is not part of the
 * answer: bring a token list for it.
 */
export function useSolanaTokenBalances({
  address,
  enabled = true,
  refetchInterval = false,
}: UseSolanaBalanceOptions = {}): UseQueryResult<
  SolanaTokenBalance[],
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
  return useQuery<SolanaTokenBalance[], SolanaRpcError>({
    queryKey: ['zerodev-solana-token-balances', url, target],
    enabled: enabled && !!url && !!target,
    refetchInterval,
    retry: false,
    queryFn: ({ signal }) => {
      if (!url || !target) throw new Error('No Solana RPC or address')
      return getTokenBalances(url, target, { signal })
    },
  })
}
