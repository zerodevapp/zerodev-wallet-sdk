import {
  type DataApiChainId,
  type DataApiEnvironment,
  useTransactionHistory,
} from '@zerodev/wallet-data'
import { useMemo } from 'react'
import type { HistoryFeed, TxHistoryEntry } from '../types'
import { toTxHistoryEntry } from '../utils/toTxHistoryEntry'
import { TxHistoryView } from './TxHistoryView'
import { useSignedOut } from './useSignedOut'

/**
 * What `TxHistory` reads. Pass the same object to `useTransactionHistory` to
 * share the widget's cache entry, for example to call `waitForTransaction`
 * after sending.
 */
export type TxHistoryDataApi = {
  /** Overrides the Data API origin. Leave it out for the hosted one. */
  baseUrl?: string | undefined
  environment?: DataApiEnvironment
  chainIds?: readonly DataApiChainId[]
}

export interface TxHistoryProps {
  /** What to read. Leave it out for mainnet history on every chain. */
  dataApi?: TxHistoryDataApi
  /** Shows the close button. Leave it out when the widget sits inline in a
   * page and has nothing to close. */
  onClose?: () => void
  className?: string
  size?: 'sm' | 'md' | 'lg'
}

/**
 * Transaction history widget. Fetches the connected ZeroDev wallet's
 * history from the Data API. It shows its loading state while the wallet
 * connects, and asks the user to sign in when none is connected.
 *
 * Works only for the ZeroDev embedded wallet: the address KMS manages for
 * the signed-in user (its Kernel account in 4337 mode). With any other
 * wallet connected it sends no request and says history is not available.
 */
export function TxHistory({
  dataApi,
  onClose,
  className,
  size,
}: TxHistoryProps) {
  const history = useTransactionHistory(dataApi)
  const signedOut = useSignedOut()

  const entries = useMemo(
    () =>
      (history.data?.pages ?? [])
        .flatMap((page) => page.items)
        .flatMap((item) => toTxHistoryEntry(item) ?? []),
    [history.data],
  )

  const feed: HistoryFeed = signedOut
    ? { status: 'disconnected' }
    : toFeed(history, entries)

  return (
    <TxHistoryView
      feed={feed}
      {...(onClose && { onClose })}
      {...(className && { className })}
      {...(size && { size })}
    />
  )
}

function toFeed(
  history: ReturnType<typeof useTransactionHistory>,
  entries: TxHistoryEntry[],
): HistoryFeed {
  // Checked first: the message holds whatever state the query is in.
  if (history.unsupportedWallet) return { status: 'unsupported' }
  if (history.status === 'pending') return { status: 'loading' }
  // TanStack reports a failed fetchNextPage or refetch as status 'error' but
  // keeps the loaded pages, so the list stays and the error shows inline.
  // Only a failure with nothing loaded replaces the list.
  if (history.data === undefined) {
    return {
      status: 'error',
      error: history.error,
      retry: () => {
        history.refetch()
      },
    }
  }
  const updatedAt = history.data.pages[0]?.cache?.fetchedAt
  // The Data API sends `next` on any page that has items. `hasMore: false`
  // says the page behind it is empty. An API without the flag keeps the
  // button.
  const lastPageHasMore = history.data.pages.at(-1)?.hasMore !== false
  return {
    status: 'ready',
    entries,
    hasMore:
      history.isLoadMoreError || (history.hasNextPage && lastPageHasMore),
    loadingMore: history.isFetchingNextPage,
    loadMore: () => {
      history.fetchNextPage()
    },
    ...(history.isLoadMoreError &&
      history.error && { loadMoreError: history.error }),
    refreshing: history.isRefetching,
    refresh: () => {
      history.refresh()
    },
    ...(history.isRefreshError &&
      history.error && { refreshError: history.error }),
    ...(updatedAt !== undefined && { updatedAt }),
  }
}
