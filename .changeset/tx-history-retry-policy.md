---
'@zerodev/wallet-data': minor
---

Transaction history treats a 429 whose body reports `reason: 'quota_exhausted'` as final: no retry, and no refetch on mount, focus or reconnect until the query is reset. `isQuotaExhaustedError` is exported so hosts can tell it apart from a transient throttle. A 429 or 503 is retried once only when Retry-After is at most 30 s away; a longer wait is no longer shortened to 30 s. `useTransactionHistory` defaults `staleTime` to 30 s, so mounting, refocusing and reconnecting no longer refetch every loaded page. A connection that breaks while the response body is read is retried like any other network failure. `transactionHistoryRetry`, `transactionHistoryRetryDelay` and `transactionHistoryQueryKey` are exported for hosts that run their own query or reset the hook's cache. The guard needs `@tanstack/react-query` 5.100.0 or later, the first release where `retryOnMount` accepts a function, so the peer range starts there.
