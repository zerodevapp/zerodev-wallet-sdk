'use client'

import { useEffect } from 'react'

/**
 * Where Meld sends the provider's tab after the purchase. Tells the demo to
 * close its checkout, then closes the tab.
 */
export default function MeldReturn() {
  useEffect(() => {
    const channel = new BroadcastChannel('meld-return')
    channel.postMessage(null)
    channel.close()
    window.close()
  }, [])

  return <p className="p-8 text-center">You can close this tab and go back.</p>
}
