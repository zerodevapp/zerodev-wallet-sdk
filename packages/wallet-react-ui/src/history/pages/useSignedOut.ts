import { useEffect, useState } from 'react'
import { useAccount, useConfig } from 'wagmi'
import { afterReconnectSettles } from '../../shared/utils/afterReconnectSettles'

/**
 * Whether no wallet is connected and none is being restored, so the history
 * query will stay disabled.
 *
 * Under wagmi's `ssr: true` the account reads `disconnected` on the server and
 * on the first client renders, before wagmi starts restoring a saved session.
 * That read is not trusted until the restore has settled, or a returning user
 * would be told to sign in.
 */
export function useSignedOut(): boolean {
  const config = useConfig()
  const [settled, setSettled] = useState(false)
  useEffect(
    () => afterReconnectSettles(config, () => setSettled(true)),
    [config],
  )
  return useAccount().status === 'disconnected' && settled
}
