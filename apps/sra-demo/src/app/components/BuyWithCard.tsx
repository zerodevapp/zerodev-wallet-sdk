'use client'

import { Button, Text } from '@zerodev/react-ui'
import { useSmartRoutingAddress } from '@zerodev/smart-routing-address-react-ui'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { MeldToken } from '../api/meld-checkout/route'

async function request<T>(init?: RequestInit): Promise<T> {
  const response = await fetch('/api/meld-checkout', init)
  const body = await response.json()
  if (!response.ok) throw new Error(body.error)
  return body
}

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error)

/**
 * Opens Meld Checkout (sandbox) in an overlay, buying the token and chain that
 * the widget shows, paid out to the smart routing address.
 */
export function BuyWithCard() {
  const { addressState, activeRoute } = useSmartRoutingAddress()
  const [tokens, setTokens] = useState<MeldToken[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null)

  useEffect(() => {
    request<MeldToken[]>()
      .then(setTokens)
      .catch((error) => setError(messageOf(error)))
  }, [])

  const address =
    addressState.status === 'success' ? addressState.address : null
  const token =
    activeRoute &&
    tokens?.find(
      ({ chainId, contractAddress }) =>
        chainId === String(activeRoute.sourceChainId) &&
        contractAddress?.toLowerCase() === activeRoute.token.toLowerCase(),
    )

  const buy = async () => {
    if (!address || !token) return
    setError(null)
    try {
      const { widgetUrl } = await request<{ widgetUrl: string }>({
        method: 'POST',
        body: JSON.stringify({
          walletAddress: address,
          currencyCode: token.currencyCode,
        }),
      })
      setCheckoutUrl(widgetUrl)
    } catch (error) {
      setError(messageOf(error))
    }
  }

  const unavailable = tokens && activeRoute && !token
  return (
    <div className="flex flex-col gap-1">
      {/* Same height and corners as the widget's "Copy Address" button. */}
      <Button
        action="secondary"
        className="zd:rounded-[14px]"
        style={{ height: 48 }}
        onClick={buy}
        disabled={!address || !token}
        text={token ? `Buy ${activeRoute.symbol} with card` : 'Buy with card'}
      />
      {(error || unavailable) && (
        <Text className="text-center" aria-live="polite">
          {error ??
            `${activeRoute?.symbol} on ${activeRoute?.sourceChainName} can't be bought with card`}
        </Text>
      )}
      {checkoutUrl && (
        <CheckoutOverlay
          url={checkoutUrl}
          onClose={() => setCheckoutUrl(null)}
        />
      )}
    </div>
  )
}

function CheckoutOverlay({
  url,
  onClose,
}: {
  url: string
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => dialog.current?.showModal(), [])
  const [src, setSrc] = useState(url)
  // Sent by /meld-return when the provider is done: show the purchase's status.
  useEffect(() => {
    const channel = new BroadcastChannel('meld-return')
    channel.onmessage = ({ data: sessionId }: MessageEvent<string>) => {
      const status = new URL(url)
      status.searchParams.set('page', 'transaction')
      status.searchParams.set('externalSessionId', sessionId)
      setSrc(status.href)
    }
    return () => channel.close()
  }, [url])

  // Outside the widget, whose styles reset all margins and paddings.
  return createPortal(
    <dialog
      ref={dialog}
      onClose={onClose}
      className="m-auto max-w-[calc(100vw-2rem)] overflow-hidden rounded-3xl bg-white backdrop:bg-black/50"
    >
      <div className="flex items-center justify-between px-5 py-3 text-ink">
        <span className="text-[15px] font-semibold">Buy with card</span>
        <button
          type="button"
          aria-label="Close"
          onClick={() => dialog.current?.close()}
          className="cursor-pointer text-2xl leading-none"
        >
          ×
        </button>
      </div>
      {/* Size and permissions from Meld's iframe guide. */}
      <iframe
        title="Meld Checkout"
        src={src}
        allow="camera; microphone; payment"
        className="h-[790px] max-h-[calc(100dvh-6rem)] w-[450px] max-w-full"
      />
    </dialog>,
    document.body,
  )
}
