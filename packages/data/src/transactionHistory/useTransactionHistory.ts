'use client'

import {
  type InfiniteData,
  type QueryObserverResult,
  type UseInfiniteQueryResult,
  useInfiniteQuery,
  useQueryClient,
} from '@tanstack/react-query'
import type {
  DataApiChainId,
  TransactionHistoryResponse,
} from '@zerodev/data-api-contract'
import type { DataApiEnvironment } from '@zerodev/data-api-stamp'
import { NotAuthenticatedError } from '@zerodev/wallet-react'
import { useCallback, useEffect, useRef } from 'react'
import {
  type Config,
  type ResolvedRegister,
  useAccount,
  useConfig,
} from 'wagmi'
import { isEmbeddedWallet, UnsupportedWalletError } from '../embeddedWallet.js'
import { getTransactionHistory } from './getTransactionHistory.js'
import {
  isQuotaExhaustedError,
  transactionHistoryRetry,
  transactionHistoryRetryDelay,
} from './query.js'

type ConfigParameter<config extends Config = Config> = {
  config?: Config | config | undefined
}

type PageParam = string | null
type QueryKey = ReturnType<typeof transactionHistoryQueryKey>
type QueryData = InfiniteData<TransactionHistoryResponse, PageParam>
// The options are read off useInfiniteQuery itself: its five type parameters
// are the same in every TanStack Query 5, while UseInfiniteQueryOptions took a
// sixth until 5.80.0.
type QueryOptions = Parameters<
  typeof useInfiniteQuery<
    TransactionHistoryResponse,
    Error,
    QueryData,
    QueryKey,
    PageParam
  >
>[0]

const WAIT_FOR_TRANSACTION_DELAYS_MS = [
  2_000, 3_000, 5_000, 8_000, 13_000, 20_000,
]

export function transactionHistoryQueryKey(input: {
  baseUrl: string
  walletAddress: string | null
  environment: DataApiEnvironment
  chainIds?: readonly DataApiChainId[] | undefined
}) {
  return ['zeroDev', 'dataApi', 'transactionHistory', input] as const
}

export function useTransactionHistory<
  config extends Config = ResolvedRegister['config'],
>(
  parameters: useTransactionHistory.Parameters<config>,
): useTransactionHistory.ReturnType {
  const { baseUrl, chainIds, query } = parameters
  const config = useConfig(parameters)
  // Wagmi 2 does not export useConnection. Wagmi 3 keeps useAccount as its
  // deprecated compatibility alias, so useAccount supports both peer majors.
  const account = useAccount({ config })
  const environment = parameters.environment ?? 'mainnet'
  const embedded = isEmbeddedWallet(account.connector)
  // History needs the ZeroDev embedded wallet. Any other wallet has none,
  // and wagmi knows the connector before it has finished reconnecting.
  const unsupportedWallet = account.connector !== undefined && !embedded
  const accountReady =
    account.status === 'connected' && account.address !== undefined
  const queryClient = useQueryClient()
  const queryKey = transactionHistoryQueryKey({
    baseUrl,
    walletAddress: embedded && accountReady ? account.address : null,
    environment,
    chainIds,
  })
  const latestQueryKey = useRef(queryKey)
  useEffect(() => {
    latestQueryKey.current = queryKey
  })
  const freshRequests = useRef(0)
  const lifetime = useRef<AbortController | null>(null)
  useEffect(() => {
    const controller =
      lifetime.current?.signal.aborted === false
        ? lifetime.current
        : new AbortController()
    lifetime.current = controller
    return () => controller.abort()
  }, [])

  const result = useInfiniteQuery({
    ...query,
    queryKey,
    initialPageParam: null,
    queryFn: ({ pageParam, signal }) => {
      if (unsupportedWallet) throw new UnsupportedWalletError()
      if (!embedded) throw new NotAuthenticatedError()
      return getTransactionHistory(config, {
        baseUrl,
        environment,
        ...(chainIds === undefined ? {} : { chainIds }),
        ...(pageParam === null
          ? { fresh: freshRequests.current > 0 }
          : { next: pageParam }),
        signal,
      })
    },
    getNextPageParam: (lastPage) => lastPage.next ?? undefined,
    enabled: embedded && accountReady && (query?.enabled ?? true),
    // TanStack's default of 0 refetches every loaded page on mount, focus and
    // reconnect.
    staleTime: query?.staleTime ?? 30_000,
    // staleTime stops holding once it has passed, and never holds a query with no
    // data. Without these, every mount and focus after the monthly budget is spent
    // would send another refused request until the next UTC month.
    // retryOnMount takes a function only from TanStack Query 5.100.0, so the
    // answer is computed here.
    retryOnMount:
      query?.retryOnMount ??
      !isQuotaExhaustedError(queryClient.getQueryState(queryKey)?.error),
    refetchOnMount: query?.refetchOnMount ?? notQuotaExhausted,
    refetchOnWindowFocus: query?.refetchOnWindowFocus ?? notQuotaExhausted,
    refetchOnReconnect: query?.refetchOnReconnect ?? notQuotaExhausted,
    retry: query?.retry ?? transactionHistoryRetry,
    retryDelay: query?.retryDelay ?? transactionHistoryRetryDelay,
  })

  const refresh = useCallback(async () => {
    freshRequests.current++
    try {
      return await result.refetch()
    } finally {
      freshRequests.current--
    }
  }, [result.refetch])

  const waitForTransaction = useCallback(
    async (txHash: string, options?: { signal?: AbortSignal }) => {
      if (unsupportedWallet) return false
      const hash = txHash.toLowerCase()
      const cached = queryClient.getQueryData<QueryData>(latestQueryKey.current)
      if (hasTransaction(cached, hash)) return true

      // A child's mount effect runs before this hook's, so it can call in
      // before the effect above has created the controller.
      lifetime.current ??= new AbortController()
      const signal = eitherSignal(lifetime.current.signal, options?.signal)
      for (const delay of WAIT_FOR_TRANSACTION_DELAYS_MS) {
        await sleep(delay, signal)
        if (signal.aborted) return false
        const { data, error } = await refresh()
        if (signal.aborted) return false
        if (hasTransaction(data, hash)) return true
        if (isQuotaExhaustedError(error)) return false
      }
      return false
    },
    [queryClient, refresh, unsupportedWallet],
  )

  // Spreading `result` would read every tracked property and subscribe the
  // component to all of them.
  // TanStack tells a failed next page from a failed refetch only from 5.36.0.
  // The query state has carried the direction of the last fetch since 5.0.0.
  // errorUpdatedAt is read so that a second failure, which leaves isError
  // true, still re-renders the caller.
  // The cache says whether a fetch failed: the result is also in error when
  // a caller's select throws, and that is not a failed fetch.
  const state = queryClient.getQueryState(queryKey)
  const failed =
    result.isError && result.errorUpdatedAt > 0 && state?.status === 'error'
  const failedDirection = failed
    ? state.fetchMeta?.fetchMore?.direction
    : undefined
  const isLoadMoreError = failedDirection === 'forward'
  const isRefreshError =
    failed && result.data !== undefined && failedDirection === undefined

  return Object.assign(result, {
    isLoadMoreError,
    isRefreshError,
    refresh,
    waitForTransaction,
    unsupportedWallet,
  })
}

function hasTransaction(data: QueryData | undefined, hash: string): boolean {
  return (
    data?.pages.some((page) =>
      page.items.some((item) => item.txHash.toLowerCase() === hash),
    ) ?? false
  )
}

/** The package also ships a React Native build, so this avoids relying on
 * `AbortSignal.any`. */
function eitherSignal(a: AbortSignal, b: AbortSignal | undefined): AbortSignal {
  if (!b) return a
  const controller = new AbortController()
  const abort = () => controller.abort()
  if (a.aborted || b.aborted) abort()
  a.addEventListener('abort', abort, { once: true })
  b.addEventListener('abort', abort, { once: true })
  return controller.signal
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve()
    const timer = setTimeout(done, ms)
    signal.addEventListener('abort', done, { once: true })
    function done() {
      clearTimeout(timer)
      signal.removeEventListener('abort', done)
      resolve()
    }
  })
}

function notQuotaExhausted(query: { state: { error: unknown } }): boolean {
  return !isQuotaExhaustedError(query.state.error)
}

export declare namespace useTransactionHistory {
  type Parameters<config extends Config = Config> = ConfigParameter<config> & {
    baseUrl: string
    chainIds?: readonly DataApiChainId[]
    environment?: DataApiEnvironment
    query?:
      | Omit<
          QueryOptions,
          'queryKey' | 'queryFn' | 'initialPageParam' | 'getNextPageParam'
        >
      | undefined
  }

  type ReturnType = UseInfiniteQueryResult<QueryData, Error> & {
    /**
     * `true` when the last `fetchNextPage` failed. The loaded pages stay. Use
     * this instead of `isFetchNextPageError`, which TanStack Query has only
     * from 5.36.0.
     */
    isLoadMoreError: boolean
    /**
     * `true` when a refetch or `refresh()` failed with pages already loaded.
     * Unlike `isRefetchError` before TanStack Query 5.36.0, it is `false` for
     * a failed `fetchNextPage`.
     */
    isRefreshError: boolean
    /**
     * Refetch every loaded page, fetching page 1 past the server cache. Spends
     * one lookup from the monthly budget.
     */
    refresh: () => Promise<QueryObserverResult<QueryData, Error>>
    /**
     * Resolve `true` once `txHash` is in a loaded page. Checks the loaded pages
     * first, then refreshes at most 6 times over about 51 s. Resolves `false`
     * on timeout, unmount, an aborted `signal`, or a spent monthly budget.
     */
    waitForTransaction: (
      txHash: string,
      options?: { signal?: AbortSignal },
    ) => Promise<boolean>
    /**
     * `true` when a wallet other than the ZeroDev embedded wallet is connected.
     * History exists only for the embedded wallet, so nothing is fetched.
     */
    unsupportedWallet: boolean
  }
}
