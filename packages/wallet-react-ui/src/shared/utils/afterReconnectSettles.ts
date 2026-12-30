import type { Config } from 'wagmi'

/** How long to wait for wagmi's reload reconnect to begin before taking the
 * page to have none: the host's provider has `reconnectOnMount` off, or it
 * ran to the end before the caller mounted. It otherwise begins within
 * microtasks of wagmi's mount. */
const RECONNECT_START_MS = 1000

/**
 * Run `fn` once wagmi's reload reconnect has settled: it reports
 * `connecting` or `reconnecting` while sweeping the connectors and a settled
 * status after. A page with no sweep (the host turned `reconnectOnMount`
 * off, or it ended before this mounted) runs `fn` after a short wait.
 */
export function afterReconnectSettles(
  config: Config,
  fn: () => void,
): () => void {
  const isSettled = (status: Config['state']['status']) =>
    status === 'connected' || status === 'disconnected'
  let sweeping = !isSettled(config.state.status)
  const stop = () => {
    unsubscribe()
    clearTimeout(timer)
  }
  const unsubscribe = config.subscribe(
    (s) => s.status,
    (status) => {
      if (!isSettled(status)) {
        sweeping = true
        return
      }
      if (!sweeping) return
      stop()
      fn()
    },
  )
  const timer = setTimeout(() => {
    if (sweeping) return
    stop()
    fn()
  }, RECONNECT_START_MS)
  return stop
}
