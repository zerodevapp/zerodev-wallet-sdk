import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, render, waitFor } from '@testing-library/react'
import { mock } from '@wagmi/core'
import { http } from 'viem'
import { mainnet } from 'viem/chains'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createConfig, createStorage, useAccount, WagmiProvider } from 'wagmi'
import { useSignedOut } from './useSignedOut'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function memoryStorage() {
  const items = new Map<string, string>()
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      items.set(key, value)
    },
    removeItem: (key: string) => {
      items.delete(key)
    },
  }
}

function ssrConfig({ savedSession }: { savedSession: boolean }) {
  return createConfig({
    chains: [mainnet],
    connectors: [
      mock({
        accounts: ['0x1111111111111111111111111111111111111111'],
        features: { reconnect: true, defaultConnected: savedSession },
      }),
    ],
    storage: createStorage({ storage: memoryStorage() }),
    ssr: true,
    transports: { [mainnet.id]: http() },
  })
}

function renderProbe(
  config: ReturnType<typeof ssrConfig>,
  { reconnectOnMount = true } = {},
) {
  const seen: { status: string; signedOut: boolean }[] = []
  function Probe() {
    const signedOut = useSignedOut()
    seen.push({ status: useAccount().status, signedOut })
    return null
  }
  render(
    <WagmiProvider config={config} reconnectOnMount={reconnectOnMount}>
      <QueryClientProvider client={new QueryClient()}>
        <Probe />
      </QueryClientProvider>
    </WagmiProvider>,
  )
  return seen
}

describe('useSignedOut under ssr: true', () => {
  it('never reports signed out while a saved session restores', async () => {
    const seen = renderProbe(ssrConfig({ savedSession: true }))
    await waitFor(() => expect(seen.at(-1)?.status).toBe('connected'))

    expect(seen[0]?.status).toBe('disconnected')
    expect(seen.filter((render) => render.signedOut)).toEqual([])
  })

  it('reports signed out once wagmi finds no session to restore', async () => {
    const seen = renderProbe(ssrConfig({ savedSession: false }))

    await waitFor(() => expect(seen.at(-1)?.signedOut).toBe(true))
    expect(seen.map((render) => render.status)).toContain('connecting')
    expect(seen[0]?.signedOut).toBe(false)
  })

  it('reports signed out after a second when wagmi restores nothing on mount', async () => {
    vi.useFakeTimers()
    const seen = renderProbe(ssrConfig({ savedSession: false }), {
      reconnectOnMount: false,
    })
    await act(() => vi.advanceTimersByTimeAsync(999))
    expect(seen.at(-1)?.signedOut).toBe(false)

    await act(() => vi.advanceTimersByTimeAsync(1))
    expect(seen.at(-1)?.signedOut).toBe(true)
  })
})
