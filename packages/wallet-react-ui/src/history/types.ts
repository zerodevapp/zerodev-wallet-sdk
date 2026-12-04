import type { IconName } from '@zerodev/react-ui'
import type {
  TransactionHistoryChain,
  TransactionHistoryTransaction,
} from '@zerodev/wallet-data'
import type { AssetFallback, StackedAsset } from './utils/toTxHistoryEntry'

export type TxHistoryStatus = 'Pending' | 'Success' | 'Failed' | 'Unknown'

export interface TxHistoryEntry {
  id: string
  /** Matches the entry to a pending transaction hash. */
  txHash: string
  /** The operation glyph: the tile when the row has no asset, a badge otherwise. */
  icon: IconName
  title: string
  /** Absent when the transaction moved no asset (deploy, execute, unparsed)
   * or moved several. */
  value?: string
  /** The token unit `value` ends with. The row keeps it visible when the
   * value truncates. Absent for NFTs and collections. */
  unit?: string
  /** The asset's image, shown in place of the operation glyph. */
  imageUri?: string
  /** Stands in for `imageUri` when it is absent or fails to load. */
  fallback?: AssetFallback
  /** Two or more assets moved: up to two of them for the tile, in order.
   * The row then has no `value`, `imageUri` or `fallback`. */
  stack?: StackedAsset[]
  chain: Pick<TransactionHistoryChain, 'name' | 'iconUri'>
  status: TxHistoryStatus
  timestampMs: number
  /** Absent for `kind: 'unparsed'` placeholders, which are inert rows. */
  transaction?: TransactionHistoryTransaction
}

/** A transaction the host app just sent, tracked until the list shows it. */
export interface PendingTransaction {
  txHash: string
  /** `polling`: refreshing on a backoff. `found`: a loaded entry has the hash.
   * `stopped`: the wait gave up (about 51 s) without finding it. */
  state: 'polling' | 'found' | 'stopped'
}

export type HistoryFeed =
  | { status: 'loading' }
  /** No wallet is connected, so nothing will load. */
  | { status: 'disconnected' }
  /** A wallet other than the ZeroDev embedded wallet is connected. */
  | { status: 'unsupported' }
  | { status: 'error'; error: Error; retry: () => void }
  | {
      status: 'ready'
      entries: TxHistoryEntry[]
      hasMore: boolean
      loadingMore: boolean
      loadMore: () => void
      /** Set when fetching the next page failed; the loaded entries stay. */
      loadMoreError?: Error
      /** Unix seconds at which the server fetched the first page. Absent
       * when the response carries no `cache`. */
      updatedAt?: number
      refreshing: boolean
      refresh: () => void
      /** Set when the last refresh failed; the loaded entries stay. */
      refreshError?: Error
      pendingTransaction?: PendingTransaction
    }
