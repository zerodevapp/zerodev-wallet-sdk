/**
 * @vitest-environment happy-dom
 *
 * A third namespace written to the chain adapter contract, end to end: the
 * types augmented, a plugin registered beside Solana, and the kit composed
 * from both. The namespace is an in-memory stand-in with no chain behind
 * it, so what this proves is the contract and the composition, not a wallet.
 */
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createStore } from '../store'
import {
  type AdapterConnectionSlice,
  createAdapterPlugin,
  type KitAdapterDefinition,
  type KitAdapterPlugin,
} from './adapter'
import { solanaAdapter } from './solana'
import { useZeroDevWalletKit } from './useZeroDevWalletKit'

afterEach(cleanup)

// --- the namespace's types -------------------------------------------------

type FakeWallet = { name: string; accounts: readonly string[] }
type FakeConnection = { wallet: FakeWallet; address: string }
type FakeMembers = { greeting: string; wave: () => string }

declare module './types' {
  interface KitWalletMap {
    'test:fake': FakeWallet
  }
  interface KitNamespaceMembersMap {
    'test:fake': FakeMembers
  }
}
declare module '../store' {
  interface KitAdapterSlices {
    'test:fake': FakeSlice
  }
}
type FakeSlice = AdapterConnectionSlice<FakeWallet, FakeConnection, void>

// --- the adapter -------------------------------------------------------------

const installed: readonly FakeWallet[] = [
  { name: 'Fake One', accounts: ['one'] },
  { name: 'Fake Two', accounts: ['two'] },
]

const fakeDefinition: KitAdapterDefinition<'test:fake', FakeConnection> = {
  namespace: 'test:fake',
  slice: (state) => state['test:fake'],
  useWallets: () => installed,
  useWalletConnect: () => false,
  // No session to restore: settle the window on mount, as the Solana
  // restore does when nothing is saved. The context carries the store.
  useRestore: ({ store }, enabled) => {
    if (enabled) store.getState()['test:fake'].settleRestore()
  },
  useMembers: (_ctx, connection) => ({
    greeting: connection ? `hello ${connection.address}` : 'hello nobody',
    wave: () => 'o/',
  }),
  walletInfo: (connection) => ({
    name: connection.wallet.name,
    source: 'other',
  }),
  connect: async ({ store }, params) => {
    const wallet = params?.wallet ?? installed[0]
    if (!wallet) throw new Error('nothing to connect')
    await store.getState()['test:fake'].connect(wallet)
  },
  disconnect: ({ store }) => store.getState()['test:fake'].disconnect(),
}

function fakeAdapter(): KitAdapterPlugin {
  return createAdapterPlugin(fakeDefinition, (set, get) => {
    const slice: FakeSlice = {
      status: 'disconnected',
      connection: null,
      restoreSettled: false,
      settleRestore: () =>
        set((s) => ({
          'test:fake': { ...s['test:fake'], restoreSettled: true },
        })),
      connect: async (wallet) => {
        const connection = { wallet, address: wallet.accounts[0] ?? '' }
        set((s) => ({
          'test:fake': { ...s['test:fake'], status: 'connected', connection },
        }))
        return connection
      },
      disconnect: async () => {
        set((s) => ({
          'test:fake': {
            ...s['test:fake'],
            status: 'disconnected',
            connection: null,
          },
        }))
      },
      restore: async () => {
        get()['test:fake'].settleRestore()
      },
    }
    return { 'test:fake': slice }
  })
}

// --- harness ----------------------------------------------------------------

let store = createStore({ adapters: [solanaAdapter(), fakeAdapter()] })
vi.mock('../shared/hooks/useKitStore', () => ({
  useKitStore: () => store,
}))
vi.mock('wagmi', () => ({
  useConfig: () => ({
    connectors: [],
    state: { connections: new Map(), current: null, status: 'disconnected' },
    setState: () => {},
    subscribe: () => () => {},
    storage: undefined,
    _internal: {
      events: { change() {}, disconnect() {}, connect() {} },
      connectors: { subscribe: () => () => {} },
    },
  }),
  useConnectors: () => [],
  useAccount: () => ({
    status: 'disconnected',
    address: undefined,
    connector: undefined,
    isConnected: false,
  }),
}))
vi.mock('@wagmi/core', () => ({
  connect: vi.fn(async () => ({})),
  disconnect: vi.fn(async () => {}),
  reconnect: vi.fn(async () => []),
}))
vi.mock('../solana/hooks/useSolanaWalletConnect', () => ({
  useSolanaWalletConnect: () => ({
    enabled: false,
    wallet: null,
    error: null,
    retry: () => {},
  }),
}))

describe('a third namespace through the contract', () => {
  it('composes into the kit beside Solana, with its own members', async () => {
    store = createStore({ adapters: [solanaAdapter(), fakeAdapter()] })
    const { result } = renderHook(() => useZeroDevWalletKit())
    const fake = result.current['test:fake']
    expect(fake.namespace).toBe('test:fake')
    expect(fake.wallets).toBe(installed)
    expect(fake.walletConnect).toBe(false)
    expect(fake.greeting).toBe('hello nobody')
    expect(fake.wave()).toBe('o/')
    // Its restore settled on mount, so it is not reconnecting; Solana sits
    // beside it, untouched.
    expect(fake.status).toBe('disconnected')
    expect(result.current.solana.namespace).toBe('solana')
    expect(result.current.solana.isConnected).toBe(false)

    await act(async () => {
      await result.current.connect({
        namespace: 'test:fake',
        wallet: installed[1],
      })
    })
    expect(result.current['test:fake'].isConnected).toBe(true)
    expect(result.current['test:fake'].address).toBe('two')
    expect(result.current['test:fake'].walletInfo).toEqual({
      name: 'Fake Two',
      source: 'other',
    })
    expect(result.current['test:fake'].greeting).toBe('hello two')
    expect(result.current.isConnected).toBe(true)
    expect(result.current.solana.isConnected).toBe(false)

    await act(async () => {
      await result.current.disconnect()
    })
    expect(result.current['test:fake'].isConnected).toBe(false)
    expect(result.current.isConnected).toBe(false)
  })

  it('disconnect-all reaches every namespace even when one adapter throws synchronously', async () => {
    const throwing = fakeAdapter()
    throwing.definition = {
      ...throwing.definition,
      disconnect: () => {
        throw new Error('fake refused')
      },
    }
    store = createStore({ adapters: [throwing, solanaAdapter()] })
    const solanaDisconnect = vi.spyOn(store.getState().solana, 'disconnect')
    const { result } = renderHook(() => useZeroDevWalletKit())
    await expect(
      act(async () => {
        await result.current.disconnect()
      }),
    ).rejects.toThrow('fake refused')
    // The failure is reported, after the others had their turn.
    expect(solanaDisconnect).toHaveBeenCalledTimes(1)
  })

  it('is read on its own through the namespaced view', async () => {
    store = createStore({ adapters: [fakeAdapter()] })
    const { result } = renderHook(() =>
      useZeroDevWalletKit({ namespace: 'test:fake' }),
    )
    await act(async () => {
      await result.current.connect()
    })
    expect(result.current.address).toBe('one')
    expect(result.current.greeting).toBe('hello one')
  })
})
