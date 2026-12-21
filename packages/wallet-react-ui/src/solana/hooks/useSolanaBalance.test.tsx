/**
 * @vitest-environment happy-dom
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { solanaAdapter } from '../../kit/solana'
import { createStore } from '../../store'
import { solanaDevnet, solanaMainnet } from '../networks'
import type { SolanaConnection } from '../types'
import { useSolanaBalance } from './useSolanaBalance'
import { useSolanaRpc } from './useSolanaRpc'
import { useSolanaTokenBalances } from './useSolanaTokenBalances'

let store = createStore()
vi.mock('../../shared/hooks/useKitStore', () => ({
  useKitStore: () => store,
}))

const connection = {
  address: 'owner-address',
} as SolanaConnection

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

/** A fetch that answers every JSON-RPC call with `result`, recording urls. */
function rpcAnswering(result: unknown) {
  const fetch = vi.fn(
    async (_url: string, _init?: RequestInit) =>
      new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
  )
  vi.stubGlobal('fetch', fetch)
  return fetch
}

beforeEach(() => {
  store = createStore()
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('useSolanaRpc', () => {
  it('gives the current network and its endpoint, and follows a switch', () => {
    const { result } = renderHook(() => useSolanaRpc())
    expect(result.current?.network).toBe(solanaMainnet)
    expect(result.current?.url).toBe('https://api.mainnet-beta.solana.com')
    act(() => store.getState().solana.switchChain('solana:devnet'))
    expect(result.current?.url).toBe('https://api.devnet.solana.com')
  })

  it('is null without the Solana adapter, or without an rpcUrl', () => {
    store = createStore({ adapters: [] })
    expect(renderHook(() => useSolanaRpc()).result.current).toBeNull()
    store = createStore({
      adapters: [
        solanaAdapter({ networks: [{ ...solanaMainnet, rpcUrl: undefined }] }),
      ],
    })
    expect(renderHook(() => useSolanaRpc()).result.current).toBeNull()
  })

  it('sends a request to the endpoint', async () => {
    const fetch = rpcAnswering(42)
    const { result } = renderHook(() => useSolanaRpc())
    await expect(result.current?.request('getSlot')).resolves.toBe(42)
    expect(fetch.mock.calls[0]?.[0]).toBe('https://api.mainnet-beta.solana.com')
  })
})

describe('useSolanaBalance', () => {
  it('stays idle without an address, then reads the connected account', async () => {
    const fetch = rpcAnswering({ context: { slot: 1 }, value: 2_000_000_000 })
    const { result, rerender } = renderHook(() => useSolanaBalance(), {
      wrapper,
    })
    expect(result.current.fetchStatus).toBe('idle')
    expect(fetch).not.toHaveBeenCalled()

    act(() => {
      store.setState((s) => ({
        solana: { ...s.solana, status: 'connected', connection },
      }))
    })
    rerender()
    await waitFor(() => expect(result.current.data).toBeDefined())
    expect(result.current.data).toEqual({ lamports: 2_000_000_000n, sol: '2' })
    const body = JSON.parse(fetch.mock.calls[0]?.[1]?.body as string) as {
      method: string
      params: unknown[]
    }
    expect(body).toMatchObject({
      method: 'getBalance',
      params: ['owner-address', { commitment: 'confirmed' }],
    })
  })

  it('reads a given address on the given endpoint, and refetches on a chain switch', async () => {
    const fetch = rpcAnswering({ context: { slot: 1 }, value: 5 })
    store = createStore({
      adapters: [
        solanaAdapter({
          networks: [
            { ...solanaMainnet, rpcUrl: 'https://main.example' },
            { ...solanaDevnet, rpcUrl: 'https://dev.example' },
          ],
        }),
      ],
    })
    const { result } = renderHook(
      () => useSolanaBalance({ address: 'other' }),
      {
        wrapper,
      },
    )
    await waitFor(() => expect(result.current.data?.lamports).toBe(5n))
    expect(fetch.mock.calls[0]?.[0]).toBe('https://main.example')

    act(() => store.getState().solana.switchChain('solana:devnet'))
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
    expect(fetch.mock.calls[1]?.[0]).toBe('https://dev.example')
  })

  it('surfaces a node error as SolanaRpcError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              jsonrpc: '2.0',
              id: 1,
              error: { code: -32600, message: 'nope' },
            }),
            { status: 200 },
          ),
      ),
    )
    const { result } = renderHook(() => useSolanaBalance({ address: 'x' }), {
      wrapper,
    })
    await waitFor(() => expect(result.current.error).not.toBeNull())
    expect(result.current.error?.name).toBe('SolanaRpcError')
    expect(result.current.error?.code).toBe(-32600)
  })
})

describe('useSolanaTokenBalances', () => {
  it('reads both programs for the connected account', async () => {
    const fetch = rpcAnswering({ context: { slot: 1 }, value: [] })
    store.setState((s) => ({
      solana: { ...s.solana, status: 'connected', connection },
    }))
    const { result } = renderHook(() => useSolanaTokenBalances(), { wrapper })
    await waitFor(() => expect(result.current.data).toEqual([]))
    expect(fetch).toHaveBeenCalledTimes(2)
  })
})
