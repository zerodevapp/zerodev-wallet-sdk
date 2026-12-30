import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  TransactionHistoryItem,
  TransactionHistoryOperation,
} from "@zerodev/wallet-data";
import {
  TRANSACTION_HISTORY_FIXTURE_LIST,
  TRANSACTION_HISTORY_FIXTURES,
} from "@zerodev/wallet-data/fixtures";
import {
  type HistoryFeed,
  type TxHistoryEntry,
  toTxHistoryEntry,
} from "@zerodev/wallet-react-ui";

/** Zerion has never labelled these on a recorded item, so the asset-less
 * execute golden stands in with the operation swapped, as the stories do. */
const BORROWED_OPERATIONS: readonly TransactionHistoryOperation[] = [
  "bid",
  "delegate",
  "revoke_delegation",
];

const HOURS_5 = 5 * 60 * 60;
export const FIXTURE_PAGE_SIZE = 12;
const LOAD_DELAY_MS = 800;

/**
 * Every published golden as a row, plus the three borrowed operations.
 * Timestamps step back five hours per row from `nowSeconds` so the list shows
 * "Today", "Yesterday" and dated headers; the unparsed golden recorded
 * without one gets one too, so it renders as an inert row.
 */
export function buildFixtureRows(nowSeconds: number): TxHistoryEntry[] {
  const borrowed: TransactionHistoryItem[] = BORROWED_OPERATIONS.map(
    (operation) => ({
      ...TRANSACTION_HISTORY_FIXTURES.executeNoAsset,
      id: `${TRANSACTION_HISTORY_FIXTURES.executeNoAsset.id}-${operation}`,
      operation,
    }),
  );
  return [...TRANSACTION_HISTORY_FIXTURE_LIST, ...borrowed].flatMap(
    (item, i) =>
      toTxHistoryEntry({ ...item, timestamp: nowSeconds - i * HOURS_5 }) ?? [],
  );
}

/**
 * A ready feed over the fixture rows that pages like the real one: Load more
 * shows its loading state for a moment, then reveals the next page, or the
 * inline error when `failNextPage` is set. Refresh spins for the same moment
 * and stamps a new `updatedAt`.
 */
export function useFixtureFeed({
  failNextPage,
}: {
  failNextPage: boolean;
}): HistoryFeed {
  const rows = useMemo(() => buildFixtureRows(Math.floor(Date.now() / 1000)), []);
  const [pages, setPages] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<Error>();
  const [refreshing, setRefreshing] = useState(false);
  const [updatedAt, setUpdatedAt] = useState(() =>
    Math.floor(Date.now() / 1000),
  );
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const refreshTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(
    () => () => {
      clearTimeout(timer.current);
      clearTimeout(refreshTimer.current);
    },
    [],
  );

  const loadMore = useCallback(() => {
    if (loadingMore) return;
    setLoadingMore(true);
    setLoadMoreError(undefined);
    timer.current = setTimeout(() => {
      setLoadingMore(false);
      if (failNextPage) {
        setLoadMoreError(new Error("Fixture page failed on request"));
      } else {
        setPages((current) => current + 1);
      }
    }, LOAD_DELAY_MS);
  }, [failNextPage, loadingMore]);

  const refresh = useCallback(() => {
    if (refreshing) return;
    setRefreshing(true);
    refreshTimer.current = setTimeout(() => {
      setRefreshing(false);
      setUpdatedAt(Math.floor(Date.now() / 1000));
    }, LOAD_DELAY_MS);
  }, [refreshing]);

  const shown = pages * FIXTURE_PAGE_SIZE;
  return {
    status: "ready",
    entries: rows.slice(0, shown),
    hasMore: shown < rows.length,
    loadingMore,
    loadMore,
    ...(loadMoreError && { loadMoreError }),
    refreshing,
    refresh,
    updatedAt,
  };
}
