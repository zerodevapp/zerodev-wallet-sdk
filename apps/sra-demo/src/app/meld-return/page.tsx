'use client'

import { useEffect } from 'react'

/**
 * Where Meld sends the provider's tab after the purchase. Tells the demo which
 * purchase to show the status of, then closes the tab.
 */
export default function MeldReturn() {
  useEffect(() => {
    const sessionId = new URLSearchParams(window.location.search).get(
      'externalSessionId',
    )
    if (sessionId) {
      const channel = new BroadcastChannel('meld-return')
      channel.postMessage(sessionId)
      channel.close()
    }
    window.close()
  }, [])

  return <p className="p-8 text-center">You can close this tab and go back.</p>
}
