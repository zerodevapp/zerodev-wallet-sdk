/**
 * @vitest-environment happy-dom
 */
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SolanaNetwork } from '../solana/networks'
import type { SolanaConnection, SolanaStandardWallet } from '../solana/types'
import { createStore } from '../store'
import { type KitAdapterDefinition, useAdapter } from './adapter'
import type { AdapterContext } from './shared'

afterEach(cleanup)

/**
 * A definition built from stubs rather than the Solana modules: what the
 * generic hook does must follow from the contract alone. It borrows the
 * Solana namespace for its types, and the real store for its slice.
 */
function fakeDefinition(overrides: Partial<FakeDefinition> = {}) {
  const wallets: readonly SolanaStandardWallet[] = []
  const restore = vi.fn()
  const connect = vi.fn(async () => {})
  const disconnect = vi.fn(async () => {})
  const definition: FakeDefinition = {
    namespace: 'solana',
    slice: (state) => state.solana,
    useWallets: () => wallets,
    useWalletConnect: () => true,
    useRestore: restore,
    useMembers: (ctx, connection) => ({
      chain: ctx.store.getState().solana.chain,
      network: ctx.store.getState().solana.networks[0] as SolanaNetwork,
      networks: ctx.store.getState().solana.networks,
      switchChain: ctx.store.getState().solana.switchChain,
      connection,
      features: [],
      signMessage: async () => {
        throw new Error('stub')
      },
      signTransaction: async () => {
        throw new Error('stub')
      },
      signAllTransactions: async () => {
        throw new Error('stub')
      },
      signAndSendTransaction: async () => {
        throw new Error('stub')
      },
    }),
    walletInfo: (connection) => ({
      name: `info:${connection.wallet.name}`,
      source: 'wallet-standard',
    }),
    connect,
    disconnect,
    ...overrides,
  }
  return { definition, restore, connect, disconnect }
}
type FakeDefinition = KitAdapterDefinition<'solana', SolanaConnection>

const connection = {
  source: 'standard' as const,
  wallet: { name: 'Stub' } as SolanaStandardWallet,
  account: {
    address: 'addr',
    publicKey: new Uint8Array(32),
    chains: ['solana:mainnet'] as const,
    features: [],
  },
  address: 'addr',
  publicKey: new Uint8Array(32),
  chains: ['solana:mainnet' as const],
}

describe('useAdapter', () => {
  const ctx = (): AdapterContext =>
    ({ store: createStore(), config: {} }) as unknown as AdapterContext

  it('reads status and connection off the definition slice, and derives the rest', () => {
    const c = ctx()
    const { definition } = fakeDefinition()
    const { result } = renderHook(() =>
      useAdapter(definition, c, { restore: false }),
    )
    expect(result.current.namespace).toBe('solana')
    expect(result.current.status).toBe('disconnected')
    expect(result.current.isConnected).toBe(false)
    expect(result.current.address).toBeUndefined()
    expect(result.current.walletInfo).toBeUndefined()
    expect(result.current.walletConnect).toBe(true)
    expect(result.current.wallets).toEqual([])

    act(() => {
      c.store.setState((s) => ({
        solana: { ...s.solana, status: 'connected', connection },
      }))
    })
    expect(result.current.isConnected).toBe(true)
    expect(result.current.address).toBe('addr')
    expect(result.current.walletInfo).toEqual({
      name: 'info:Stub',
      source: 'wallet-standard',
    })
    // The members are spread onto the adapter.
    expect(result.current.connection).toBe(connection)
    expect(result.current.chain).toBe('solana:mainnet')
  })

  it('reports the restore window as reconnecting until the slice settles it', () => {
    const c = ctx()
    const { definition, restore } = fakeDefinition()
    const { result } = renderHook(() =>
      useAdapter(definition, c, { restore: true }),
    )
    expect(restore).toHaveBeenLastCalledWith(c, true)
    expect(result.current.status).toBe('reconnecting')
    expect(result.current.isReconnecting).toBe(true)
    act(() => c.store.getState().solana.settleRestore())
    expect(result.current.status).toBe('disconnected')
  })

  it('does not report reconnecting when restore is off', () => {
    const c = ctx()
    const { definition, restore } = fakeDefinition()
    const { result } = renderHook(() =>
      useAdapter(definition, c, { restore: false }),
    )
    expect(restore).toHaveBeenLastCalledWith(c, false)
    expect(result.current.status).toBe('disconnected')
  })

  it('routes connect and disconnect to the definition with the context', async () => {
    const c = ctx()
    const { definition, connect, disconnect } = fakeDefinition()
    const { result } = renderHook(() =>
      useAdapter(definition, c, { restore: false }),
    )
    const wallet = { name: 'W' } as SolanaStandardWallet
    await result.current.connect({ wallet })
    expect(connect).toHaveBeenCalledWith(c, { wallet })
    await result.current.disconnect()
    expect(disconnect).toHaveBeenCalledWith(c)
  })

  it('lets the core win over a member of the same name', () => {
    const c = ctx()
    const { definition } = fakeDefinition()
    const members = definition.useMembers
    definition.useMembers = (...args) =>
      ({ ...members(...args), status: 'connected' }) as never
    const { result } = renderHook(() =>
      useAdapter(definition, c, { restore: false }),
    )
    expect(result.current.status).toBe('disconnected')
  })

  it('keeps walletInfo identity across unrelated re-renders', () => {
    const c = ctx()
    c.store.setState((s) => ({
      solana: { ...s.solana, status: 'connected', connection },
    }))
    const { definition } = fakeDefinition()
    const { result, rerender } = renderHook(() =>
      useAdapter(definition, c, { restore: false }),
    )
    const { walletInfo } = result.current
    rerender()
    expect(result.current.walletInfo).toBe(walletInfo)
  })
})
