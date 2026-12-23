/**
 * @vitest-environment happy-dom
 */
import { act, cleanup, renderHook } from '@testing-library/react'
import type { WalletAccount } from '@wallet-standard/base'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthFlowDismissedError } from '../auth/utils/isCancellationError'
import { SolanaFeatureUnsupportedError } from '../solana/signing'
import type { SolanaStandardWallet } from '../solana/types'
import { createStore } from '../store'
import { useZeroDevWalletKit } from './useZeroDevWalletKit'

afterEach(cleanup)

// --- wagmi stand-ins -------------------------------------------------------

type FakeConnector = {
  uid: string
  id: string
  name: string
  type: string
  icon?: string
  getKitStore?: () => unknown
  disconnect?: ReturnType<typeof vi.fn>
  emitter?: ReturnType<typeof fakeEmitter>
  zdWalletConnect?: true
}

/** The slice of a connector's emitter the kit touches: wagmi's self-connect
 * listener sits on every injected connector after setup. */
function fakeEmitter() {
  const listeners = new Map<string, Set<unknown>>()
  return {
    on: (event: string, fn: unknown) => {
      listeners.set(event, (listeners.get(event) ?? new Set()).add(fn))
    },
    off: (event: string, fn: unknown) => {
      listeners.get(event)?.delete(fn)
    },
    emit: (event: string, payload: unknown) => {
      for (const fn of listeners.get(event) ?? [])
        (fn as (p: unknown) => void)(payload)
    },
    listenerCount: (event: string) => listeners.get(event)?.size ?? 0,
  }
}

let store = createStore()
const kitConnector: FakeConnector = {
  uid: 'kit',
  id: 'zerodev-wallet',
  name: 'ZeroDev',
  type: 'injected',
  getKitStore: () => store,
  emitter: fakeEmitter(),
}
const metamask: FakeConnector = {
  uid: 'mm',
  id: 'io.metamask',
  name: 'MetaMask',
  type: 'injected',
  emitter: fakeEmitter(),
}
const rabby: FakeConnector = {
  uid: 'rb',
  id: 'io.rabby',
  name: 'Rabby',
  type: 'injected',
  emitter: fakeEmitter(),
}
/** An installed Phantom extension: shares its name with Phantom on a phone. */
const phantomExtension: FakeConnector = {
  uid: 'ph',
  id: 'app.phantom',
  name: 'Phantom',
  type: 'injected',
  disconnect: vi.fn(async () => {}),
  emitter: fakeEmitter(),
}

const storage = new Map<string, unknown>()
const events = { change() {}, disconnect() {}, connect() {} }
function makeConfig() {
  const state = {
    connections: new Map<
      string,
      { connector: FakeConnector & { emitter: ReturnType<typeof fakeEmitter> } }
    >(),
    current: null as string | null,
    status: 'disconnected' as string,
  }
  type Subscription = {
    select: (s: typeof state) => unknown
    listener: (selected: unknown, previous: unknown) => void
  }
  const subscriptions = new Set<Subscription>()
  return {
    connectors: [
      kitConnector,
      metamask,
      rabby,
      phantomExtension,
      {
        uid: 'inj',
        id: 'injected',
        name: 'Injected',
        type: 'injected',
        emitter: fakeEmitter(),
      },
    ] as FakeConnector[],
    state,
    setState: (fn: (s: typeof state) => typeof state) => {
      const before = [...subscriptions].map((sub) => sub.select(state))
      Object.assign(state, fn(state))
      ;[...subscriptions].forEach((sub, i) => {
        const after = sub.select(state)
        if (!Object.is(after, before[i])) sub.listener(after, before[i])
      })
    },
    subscribe: (
      select: Subscription['select'],
      listener: Subscription['listener'],
    ) => {
      const sub = { select, listener }
      subscriptions.add(sub)
      return () => {
        subscriptions.delete(sub)
      }
    },
    storage: {
      getItem: async (k: string) => storage.get(k) ?? null,
      setItem: async (k: string, v: unknown) => {
        storage.set(k, v)
      },
      removeItem: async (k: string) => {
        storage.delete(k)
      },
    },
    _internal: { events, connectors: { subscribe: () => () => {} } },
  }
}
let config = makeConfig()
const account = {
  status: 'disconnected' as string,
  address: undefined as string | undefined,
  connector: undefined as FakeConnector | undefined,
  isConnected: false,
}

/** wagmi's status moving, as its own connect action moves it. */
function setEvmStatus(status: string) {
  config.setState((s) => ({ ...s, status }))
  account.status = status
}

function connectEvm(connector: FakeConnector, address = '0xabc') {
  config.state.connections.set(connector.uid, {
    connector: { ...connector, emitter: connector.emitter ?? fakeEmitter() },
  })
  config.state.current = connector.uid
  config.state.status = 'connected'
  account.status = 'connected'
  account.address = address
  account.connector = connector
  account.isConnected = true
}

const core = {
  connect: vi.fn(async () => ({})),
  disconnect: vi.fn(
    async (_config: unknown, _params: { connector: { uid: string } }) => {},
  ),
  reconnect: vi.fn(async (): Promise<unknown[]> => []),
}
vi.mock('@wagmi/core', () => ({
  connect: (...args: unknown[]) =>
    core.connect(...(args as Parameters<typeof core.connect>)),
  disconnect: (...args: unknown[]) =>
    core.disconnect(...(args as Parameters<typeof core.disconnect>)),
  reconnect: (...args: unknown[]) =>
    core.reconnect(...(args as Parameters<typeof core.reconnect>)),
}))
vi.mock('wagmi', () => ({
  useConfig: () => config,
  useConnectors: () => config.connectors,
  useAccount: () => account,
}))
vi.mock('../shared/hooks/useKitStore', () => ({
  useKitStore: () => store,
}))
// The WalletConnect door, as the auto-reconnect and the hook read it.
const walletConnectDoor = {
  enabled: false,
  wallet: null as SolanaStandardWallet | null,
  error: null as string | null,
  retry: () => {},
}
vi.mock('../solana/hooks/useSolanaWalletConnect', () => ({
  useSolanaWalletConnect: () => walletConnectDoor,
}))
const LAST_WALLET_KEY = 'zerodev:solana:lastWallet'

// --- Solana stand-ins ------------------------------------------------------

const solanaAccount: WalletAccount = {
  address: '7S3P4HxJpyyigGzodYwHtCxZyUQe9JiBMHyRWXArAaKv',
  publicKey: new Uint8Array(32).fill(1),
  chains: ['solana:mainnet'],
  features: ['solana:signMessage'],
}

function solanaWallet(name: string, source?: 'walletconnect') {
  const disconnect = vi.fn(async () => {})
  const connect = vi.fn(async () => ({ accounts: [solanaAccount] }))
  const wallet = {
    version: '1.0.0',
    name,
    ...(source && { source }),
    icon: 'data:image/svg+xml;base64,',
    chains: ['solana:mainnet'],
    accounts: [solanaAccount],
    features: {
      'standard:connect': { version: '1.0.0', connect },
      'standard:disconnect': { version: '1.0.0', disconnect },
    },
  } as unknown as SolanaStandardWallet
  return { wallet, connect, disconnect }
}

beforeEach(() => {
  store = createStore()
  config = makeConfig()
  storage.clear()
  window.localStorage.clear()
  walletConnectDoor.enabled = false
  walletConnectDoor.wallet = null
  walletConnectDoor.error = null
  account.status = 'disconnected'
  account.address = undefined
  account.connector = undefined
  account.isConnected = false
  // Reset, not clear: a test may queue a one-off implementation that its
  // code path never consumes, and clear would leak it into the next test.
  core.connect.mockReset().mockResolvedValue({})
  core.disconnect.mockReset().mockResolvedValue(undefined)
  core.reconnect.mockReset().mockResolvedValue([])
  phantomExtension.disconnect?.mockClear()
  // A fresh wagmi config arms its self-connect listener on every injected
  // connector.
  for (const c of [metamask, rabby, phantomExtension]) {
    c.emitter = fakeEmitter()
    c.emitter.on('connect', events.connect)
  }
})

const render = () =>
  renderHook(() => useZeroDevWalletKit({ reconnectOnMount: false }))

describe('useZeroDevWalletKit', () => {
  it('reads both namespaces as disconnected by default', () => {
    const { result } = render()
    expect(result.current.eip155.isConnected).toBe(false)
    expect(result.current.solana.isConnected).toBe(false)
    expect(result.current.isConnected).toBe(false)
    expect(result.current.isReconnecting).toBe(false)
  })

  it('lists installed EVM wallets without the generic injected and kit connectors', () => {
    const { result } = render()
    expect(result.current.eip155.wallets.map((c) => c.id)).toEqual([
      'io.metamask',
      'io.rabby',
      'app.phantom',
    ])
    expect(result.current.eip155.walletConnect).toBe(false)
    expect(result.current.solana.walletConnect).toBe(false)
  })

  describe('one namespace', () => {
    it('returns the Solana adapter alone, with its own connect and disconnect', async () => {
      const { wallet, disconnect } = solanaWallet('Phantom')
      connectEvm(rabby)
      const { result } = renderHook(() =>
        useZeroDevWalletKit({ namespace: 'solana', reconnectOnMount: false }),
      )
      expect(result.current.namespace).toBe('solana')
      expect(result.current.isConnected).toBe(false)
      await act(async () => {
        await result.current.connect({ wallet })
      })
      expect(result.current.isConnected).toBe(true)
      expect(result.current.address).toBe(solanaAccount.address)
      await act(async () => {
        await result.current.disconnect()
      })
      expect(disconnect).toHaveBeenCalled()
      expect(result.current.isConnected).toBe(false)
      // Solana alone: the EVM connection stays.
      expect(core.disconnect).not.toHaveBeenCalled()
    })

    it('returns the EVM adapter alone, reading wagmi', async () => {
      connectEvm(metamask)
      const { result } = renderHook(() =>
        useZeroDevWalletKit({ namespace: 'eip155', reconnectOnMount: false }),
      )
      expect(result.current.namespace).toBe('eip155')
      expect(result.current.isConnected).toBe(true)
      expect(result.current.wallets.map((c) => c.id)).toEqual([
        'io.metamask',
        'io.rabby',
        'app.phantom',
      ])
      await act(async () => {
        await result.current.connect({ wallet: rabby as never })
      })
      expect(core.connect).toHaveBeenCalledWith(config, { connector: rabby })
    })
  })

  it('reflects the Solana slot, with the wallet identity', async () => {
    const { wallet } = solanaWallet('Phantom')
    const { result } = render()
    await act(async () => {
      await result.current.connect({ namespace: 'solana', wallet })
    })
    expect(result.current.solana.isConnected).toBe(true)
    expect(result.current.solana.address).toBe(solanaAccount.address)
    expect(result.current.solana.walletInfo?.name).toBe('Phantom')
    expect(result.current.isConnected).toBe(true)
    expect(result.current.eip155.isConnected).toBe(false)
  })

  it('reports a silent Solana restore as reconnecting', async () => {
    const { wallet, connect } = solanaWallet('Phantom')
    let release!: () => void
    connect.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ accounts: [solanaAccount] })
        }),
    )
    const { result } = render()
    let pending!: Promise<unknown>
    act(() => {
      pending = store.getState().solana.connect(wallet, { silent: true })
    })
    expect(result.current.solana.status).toBe('reconnecting')
    expect(result.current.solana.isReconnecting).toBe(true)
    expect(result.current.isReconnecting).toBe(true)
    await act(async () => {
      release()
      await pending
    })
    expect(result.current.solana.isReconnecting).toBe(false)
    expect(result.current.solana.isConnected).toBe(true)
  })

  it('stays connected while another connector is connecting beside the current one', () => {
    // wagmi 3 flips status to `connecting` for any connect, even with a
    // current connection (the sign-up sheet preloads its WalletConnect
    // pairing); the current connection still has an address and is live.
    connectEvm(metamask)
    account.status = 'connecting'
    const { result } = render()
    expect(result.current.eip155.isConnected).toBe(true)
    expect(result.current.eip155.status).toBe('connected')
    expect(result.current.isConnected).toBe(true)
  })

  it('is not connected during an initial connect with nothing current', () => {
    account.status = 'connecting'
    const { result } = render()
    expect(result.current.eip155.isConnected).toBe(false)
    expect(result.current.eip155.status).toBe('connecting')
  })

  describe('a preloaded WalletConnect pairing', () => {
    // The sign-up sheet kicks a WalletConnect connect on mount so a QR is
    // ready; wagmi reports it as `connecting` until a scan or the
    // proposal's expiry, minutes after the sheet closed.
    beforeEach(() => {
      setEvmStatus('connecting')
      store.getState().beginEvmPairingPreload()
    })

    it('reads disconnected once the sheet is closed', () => {
      const { result } = render()
      expect(result.current.eip155.status).toBe('disconnected')
      expect(result.current.eip155.isConnected).toBe(false)
      expect(result.current.isConnected).toBe(false)
    })

    it('reads connecting while the sheet is open', () => {
      store.getState().auth.goToStep('sign-up')
      const { result } = render()
      expect(result.current.eip155.status).toBe('connecting')
    })

    it("reads disconnected at the flow's terminal authenticated step, which renders nothing", () => {
      store.getState().auth.goToStep('sign-up')
      store.getState().auth.goToStep('authenticated')
      const { result } = render()
      expect(result.current.eip155.status).toBe('disconnected')
    })

    it("reads connecting while a sign-up wallet row's request is open", () => {
      store.getState().beginEvmConnect()
      const { result, rerender } = render()
      expect(result.current.eip155.status).toBe('connecting')
      act(() => store.getState().endEvmConnect())
      rerender()
      expect(result.current.eip155.status).toBe('disconnected')
    })

    it('reads connecting again once the pairing settles and something else connects', () => {
      const { result, rerender } = render()
      expect(result.current.eip155.status).toBe('disconnected')
      act(() => store.getState().endEvmPairingPreload())
      rerender()
      expect(result.current.eip155.status).toBe('connecting')
    })

    it("reads connecting during the kit's own wallet connect beside it", async () => {
      let finish = () => {}
      core.connect.mockImplementationOnce(
        () =>
          new Promise<object>((resolve) => {
            finish = () => resolve({})
          }),
      )
      const { result, rerender } = render()
      expect(result.current.eip155.status).toBe('disconnected')

      let pending: Promise<void> = Promise.resolve()
      act(() => {
        pending = result.current.eip155.connect({ wallet: metamask as never })
      })
      rerender()
      expect(result.current.eip155.status).toBe('connecting')

      // Let the connect reach wagmi's connect (storage and reconnect first).
      await act(async () => {})
      await act(async () => {
        finish()
        await pending
      })
      rerender()
      expect(result.current.eip155.status).toBe('disconnected')
    })

    // wagmi announces a connect's start on its connector and nothing at
    // its end: that is wagmi's status moving on.
    const startsConnect = (connector: FakeConnector) =>
      act(() => connector.emitter?.emit('message', { type: 'connecting' }))

    it("reads connecting while a connect the host started on wagmi directly is open beside it, until wagmi's status moves", () => {
      const { result, rerender } = render()
      expect(result.current.eip155.status).toBe('disconnected')
      startsConnect(metamask)
      rerender()
      expect(result.current.eip155.status).toBe('connecting')
      // The wallet declined: wagmi's connect ends on `disconnected`...
      act(() => setEvmStatus('disconnected'))
      rerender()
      expect(result.current.eip155.status).toBe('disconnected')
      // ...and the preload alone is `connecting` again, which is forgotten.
      act(() => setEvmStatus('connecting'))
      rerender()
      expect(result.current.eip155.status).toBe('disconnected')
    })

    it("reads connecting while the host drives the kit connector's own connect through wagmi", () => {
      const { result, rerender } = render()
      startsConnect(kitConnector)
      rerender()
      expect(result.current.eip155.status).toBe('connecting')
    })

    it("leaves the preload's own start out", () => {
      const walletConnect: FakeConnector = {
        uid: 'wc',
        id: 'walletConnect',
        name: 'WalletConnect',
        type: 'walletConnect',
        zdWalletConnect: true,
        emitter: fakeEmitter(),
      }
      config.connectors = [...config.connectors, walletConnect]
      const { result, rerender } = render()
      startsConnect(walletConnect)
      rerender()
      expect(result.current.eip155.status).toBe('disconnected')
    })

    it('never hides a live connection', () => {
      connectEvm(metamask)
      account.status = 'connecting'
      const { result } = render()
      expect(result.current.eip155.status).toBe('connected')
    })
  })

  it('reflects the wagmi connection as the EVM side', () => {
    connectEvm(metamask)
    const { result } = render()
    expect(result.current.eip155.isConnected).toBe(true)
    expect(result.current.eip155.address).toBe('0xabc')
    expect(result.current.eip155.walletInfo?.name).toBe('MetaMask')
  })

  describe('restore after a reload', () => {
    const saveLast = (name: string, source: 'standard' | 'walletconnect') =>
      window.localStorage.setItem(
        LAST_WALLET_KEY,
        JSON.stringify({ name, source }),
      )
    const renderLive = () => {
      const seen: boolean[] = []
      const rendered = renderHook(() => {
        const kit = useZeroDevWalletKit()
        seen.push(kit.solana.isReconnecting)
        return kit
      })
      return { ...rendered, seen }
    }

    it("takes wagmi's self-connect listener off the saved wallet's EVM connector, and only that one", async () => {
      saveLast('MetaMask', 'standard')
      renderLive()
      await act(async () => {})
      // A multichain wallet announces its EVM accounts after a reload; with
      // the listener gone wagmi cannot adopt that side on its own.
      expect(metamask.emitter?.listenerCount('connect')).toBe(0)
      expect(rabby.emitter?.listenerCount('connect')).toBe(1)
    })

    it("writes the saved wallet's disconnected shim ahead of wagmi's reload reconnect", async () => {
      saveLast('MetaMask', 'standard')
      renderLive()
      await act(async () => {})
      expect(storage.get(`${metamask.id}.disconnected`)).toBe(true)
      expect(storage.has(`${rabby.id}.disconnected`)).toBe(false)
    })

    it("detaches the saved wallet's EVM side when the reload reconnect adopts it anyway", async () => {
      vi.useFakeTimers()
      try {
        saveLast('MetaMask', 'standard')
        renderLive()
        await act(async () => {})
        // The sweep ran to the end with MetaMask authorised (its shim had
        // been deleted). No status change reaches the guard through this
        // config stand-in, so it acts once the wait for a sweep runs out.
        connectEvm(metamask)
        await act(async () => {
          await vi.advanceTimersByTimeAsync(1000)
        })
        expect(config.state.connections.size).toBe(0)
        expect(config.state.status).toBe('disconnected')
      } finally {
        vi.useRealTimers()
      }
    })

    it('keeps an EVM connection wagmi restored from before the reload', async () => {
      saveLast('MetaMask', 'standard')
      // MetaMask was connected on purpose: the kit connector read it off
      // wagmi's record at load, and the reload reconnect restores it.
      store
        .getState()
        .setEvmConnectionsAtLoad(
          Promise.resolve([{ id: metamask.id, name: metamask.name }]),
        )
      connectEvm(metamask)
      renderLive()
      await act(async () => {})
      expect(storage.has(`${metamask.id}.disconnected`)).toBe(false)
      expect(metamask.emitter?.listenerCount('connect')).toBe(1)
      expect(config.state.connections.size).toBe(1)
    })

    it('leaves the EVM connectors alone when the saved wallet is a WalletConnect session', async () => {
      saveLast('Phantom', 'walletconnect')
      renderLive()
      await act(async () => {})
      expect(phantomExtension.emitter?.listenerCount('connect')).toBe(1)
    })

    it('leaves the EVM connectors alone with reconnectOnMount off', async () => {
      saveLast('MetaMask', 'standard')
      render()
      await act(async () => {})
      expect(metamask.emitter?.listenerCount('connect')).toBe(1)
    })

    it('reports reconnecting on the first render with nothing saved, then settles at once', async () => {
      // No storage read during render: the server and the first client
      // render agree, and the effect's first run settles the window.
      const { result, seen } = renderLive()
      expect(seen[0]).toBe(true)
      await act(async () => {})
      expect(result.current.solana.isReconnecting).toBe(false)
      expect(result.current.solana.status).toBe('disconnected')
    })

    it('keeps a saved installed wallet reconnecting while it may still announce, then settles', async () => {
      vi.useFakeTimers()
      try {
        saveLast('Phantom', 'standard')
        const { result, seen } = renderLive()
        expect(seen[0]).toBe(true)
        await act(async () => {})
        // The registry has no Phantom yet. Late registration and SSR
        // hydration both look like this for a moment, so the restore
        // stays pending for a grace period instead of settling empty.
        expect(result.current.solana.isReconnecting).toBe(true)
        await act(async () => {
          vi.advanceTimersByTime(1500)
        })
        // Still absent after the grace: uninstalled. Now it settles.
        expect(result.current.solana.isReconnecting).toBe(false)
        expect(result.current.solana.status).toBe('disconnected')
        expect(result.current.solana.isConnected).toBe(false)
      } finally {
        vi.useRealTimers()
      }
    })

    it('stays reconnecting while the WalletConnect provider loads, then restores through it', async () => {
      saveLast('Phantom', 'walletconnect')
      walletConnectDoor.enabled = true
      const { result, rerender } = renderLive()
      await act(async () => {})
      expect(result.current.solana.isReconnecting).toBe(true)
      expect(result.current.solana.status).toBe('reconnecting')
      expect(result.current.isReconnecting).toBe(true)

      const { wallet, connect } = solanaWallet('Phantom', 'walletconnect')
      walletConnectDoor.wallet = wallet
      await act(async () => {
        rerender()
      })
      expect(connect).toHaveBeenCalledWith({ silent: true })
      expect(result.current.solana.isConnected).toBe(true)
      expect(result.current.solana.isReconnecting).toBe(false)
    })

    it('settles when the WalletConnect provider fails to load', async () => {
      saveLast('Phantom', 'walletconnect')
      walletConnectDoor.enabled = true
      walletConnectDoor.error = 'import failed'
      const { result } = renderLive()
      await act(async () => {})
      expect(result.current.solana.isReconnecting).toBe(false)
    })

    it('settles when the saved WalletConnect door is no longer configured', async () => {
      saveLast('Phantom', 'walletconnect')
      const { result } = renderLive()
      await act(async () => {})
      expect(result.current.solana.isReconnecting).toBe(false)
    })

    it('settles when the silent connect is refused', async () => {
      saveLast('Phantom', 'walletconnect')
      walletConnectDoor.enabled = true
      const { wallet, connect } = solanaWallet('Phantom', 'walletconnect')
      connect.mockRejectedValueOnce(new Error('not authorised'))
      walletConnectDoor.wallet = wallet
      const { result } = renderLive()
      await act(async () => {})
      expect(result.current.solana.isReconnecting).toBe(false)
      expect(result.current.solana.isConnected).toBe(false)
    })

    it('never reports a pending restore with reconnectOnMount off', () => {
      saveLast('Phantom', 'standard')
      const { result } = render()
      expect(result.current.solana.isReconnecting).toBe(false)
    })
  })

  describe('registered adapters', () => {
    it('has no Solana adapter when none is registered, and says so for the namespaced view', async () => {
      store = createStore({ adapters: [] })
      const { result } = render()
      expect(result.current.eip155.status).toBe('disconnected')
      expect(result.current.solana).toBeUndefined()
      expect(result.current.isConnected).toBe(false)
      expect(() =>
        renderHook(() =>
          useZeroDevWalletKit({ namespace: 'solana', reconnectOnMount: false }),
        ),
      ).toThrow('No adapter is registered for the solana namespace')
      await expect(
        result.current.connect({ namespace: 'solana' }),
      ).rejects.toThrow('No adapter is registered for the solana namespace')
    })

    it('disconnects without a Solana adapter', async () => {
      store = createStore({ adapters: [] })
      connectEvm(metamask)
      const { result } = render()
      await act(async () => {
        await result.current.disconnect()
      })
      expect(core.disconnect).toHaveBeenCalledTimes(1)
    })
  })

  describe('Solana signing', () => {
    /** A wallet whose features relay, as Phantom's do, with the account
     * declaring the given subset of them. */
    function signingWallet(
      accountFeatures: readonly string[] = [
        'solana:signMessage',
        'solana:signTransaction',
      ],
    ) {
      const signedAccount = { ...solanaAccount, features: accountFeatures }
      const signMessage = vi.fn(async () => [
        { signature: new Uint8Array([9]), signedMessage: new Uint8Array([1]) },
      ])
      const signTransaction = vi.fn(
        async (...inputs: { transaction: Uint8Array }[]) =>
          inputs.map(({ transaction }) => ({
            signedTransaction: new Uint8Array([...transaction, 0xff]),
          })),
      )
      const wallet = {
        version: '1.0.0',
        name: 'Phantom',
        icon: 'data:image/svg+xml;base64,',
        chains: ['solana:mainnet'],
        accounts: [signedAccount],
        features: {
          'standard:connect': {
            version: '1.0.0',
            connect: async () => ({ accounts: [signedAccount] }),
          },
          'standard:disconnect': {
            version: '1.0.0',
            disconnect: async () => {},
          },
          'solana:signMessage': { version: '1.1.0', signMessage },
          'solana:signTransaction': { version: '1.0.0', signTransaction },
        },
      } as unknown as SolanaStandardWallet
      return { wallet, account: signedAccount, signMessage, signTransaction }
    }

    it('reads the declared networks and the current chain, and switches within them', () => {
      const { result } = render()
      expect(result.current.solana.chain).toBe('solana:mainnet')
      expect(result.current.solana.networks.map((n) => n.chain)).toEqual([
        'solana:mainnet',
        'solana:devnet',
      ])
      act(() => result.current.solana.switchChain('solana:devnet'))
      expect(result.current.solana.chain).toBe('solana:devnet')
      expect(() => result.current.solana.switchChain('solana:testnet')).toThrow(
        'not among the declared Solana networks',
      )
    })

    it('signs on the current chain by default, and follows a switch', async () => {
      const { wallet, signTransaction } = signingWallet()
      const { result } = render()
      await act(async () => {
        await result.current.connect({ namespace: 'solana', wallet })
      })
      await result.current.solana.signTransaction(new Uint8Array([1]))
      expect(signTransaction).toHaveBeenLastCalledWith(
        expect.objectContaining({ chain: 'solana:mainnet' }),
      )
      // The connected account lists mainnet only (see `solanaAccount`), so
      // a switch to devnet makes the default call reject before the wallet.
      act(() => result.current.solana.switchChain('solana:devnet'))
      await expect(
        result.current.solana.signTransaction(new Uint8Array([1])),
      ).rejects.toThrow('not available on solana:devnet')
      expect(signTransaction).toHaveBeenCalledTimes(1)
    })

    it('declares no feature and rejects signing while disconnected', async () => {
      const { result } = render()
      expect(result.current.solana.connection).toBeNull()
      expect(result.current.solana.features).toEqual([])
      await expect(
        result.current.solana.signMessage(new Uint8Array([1])),
      ).rejects.toBeInstanceOf(SolanaFeatureUnsupportedError)
    })

    it('relays to the connected wallet through the adapter', async () => {
      const { wallet, account, signMessage, signTransaction } = signingWallet()
      const { result } = render()
      await act(async () => {
        await result.current.connect({ namespace: 'solana', wallet })
      })
      const solana = result.current.solana
      expect(solana.connection?.wallet).toBe(wallet)
      expect(solana.connection?.account).toEqual(account)
      expect(solana.connection?.address).toBe(solana.address)
      expect(solana.features).toEqual([
        'solana:signMessage',
        'solana:signTransaction',
      ])

      const message = new Uint8Array([104, 105])
      await expect(solana.signMessage(message)).resolves.toEqual({
        signature: new Uint8Array([9]),
        signedMessage: new Uint8Array([1]),
      })
      expect(signMessage).toHaveBeenCalledWith({ account, message })

      await expect(
        solana.signAllTransactions([new Uint8Array([1]), new Uint8Array([2])]),
      ).resolves.toEqual([new Uint8Array([1, 0xff]), new Uint8Array([2, 0xff])])
      expect(signTransaction).toHaveBeenCalledTimes(1)
      // Nothing declared `solana:signAndSendTransaction`.
      await expect(
        solana.signAndSendTransaction(new Uint8Array([1])),
      ).rejects.toMatchObject({
        name: 'SolanaFeatureUnsupportedError',
        feature: 'solana:signAndSendTransaction',
        reason: 'wallet',
      })
    })

    it('declares only what the connected account declares', async () => {
      const { wallet } = signingWallet(['solana:signMessage'])
      const { result } = render()
      await act(async () => {
        await result.current.connect({ namespace: 'solana', wallet })
      })
      expect(result.current.solana.features).toEqual(['solana:signMessage'])
      await expect(
        result.current.solana.signTransaction(new Uint8Array([1])),
      ).rejects.toMatchObject({ reason: 'account' })
    })

    it('keeps the methods identity across unrelated re-renders, and drops them on disconnect', async () => {
      const { wallet } = signingWallet()
      const { result, rerender } = render()
      await act(async () => {
        await result.current.connect({ namespace: 'solana', wallet })
      })
      const { signMessage, connection } = result.current.solana
      rerender()
      expect(result.current.solana.signMessage).toBe(signMessage)
      expect(result.current.solana.connection).toBe(connection)

      await act(async () => {
        await result.current.disconnect({ namespace: 'solana' })
      })
      expect(result.current.solana.connection).toBeNull()
      expect(result.current.solana.features).toEqual([])
      expect(result.current.solana.signMessage).not.toBe(signMessage)
    })

    it('reads the namespaced view the same way', async () => {
      const { wallet } = signingWallet()
      const { result } = renderHook(() =>
        useZeroDevWalletKit({ namespace: 'solana', reconnectOnMount: false }),
      )
      await act(async () => {
        await result.current.connect({ wallet })
      })
      expect(result.current.connection?.wallet).toBe(wallet)
      expect(result.current.features).toContain('solana:signMessage')
    })
  })

  describe('connect', () => {
    it('never uses the reconnect path while another EVM wallet is connected', async () => {
      // wagmi's reconnect is startup code: on success it replaces the whole
      // connection map with the one wallet, and when the wallet declines it
      // wipes the map. Reproduce that so a regression shows.
      connectEvm(metamask)
      core.reconnect.mockImplementationOnce(async () => {
        config.state.connections.clear()
        config.state.current = null
        config.state.status = 'disconnected'
        return []
      })
      const { result } = render()
      await act(async () => {
        await result.current.connect({
          namespace: 'eip155',
          wallet: rabby as never,
        })
      })
      expect(core.reconnect).not.toHaveBeenCalled()
      expect(core.connect).toHaveBeenCalledWith(config, { connector: rabby })
      // The embedded/MetaMask connection survived the add.
      expect(config.state.connections.has('mm')).toBe(true)
      expect(config.state.current).toBe('mm')
    })

    it('does nothing for the wallet that is already current', async () => {
      connectEvm(metamask)
      const { result } = render()
      await act(async () => {
        await result.current.connect({
          namespace: 'eip155',
          wallet: metamask as never,
        })
      })
      expect(core.reconnect).not.toHaveBeenCalled()
      expect(core.connect).not.toHaveBeenCalled()
    })

    it('tries a silent EVM reconnect before prompting an installed wallet', async () => {
      storage.set('io.metamask.disconnected', true)
      core.reconnect.mockResolvedValueOnce([{ accounts: ['0xabc'] }])
      const { result } = render()
      await act(async () => {
        await result.current.connect({
          namespace: 'eip155',
          wallet: metamask as never,
        })
      })
      expect(storage.has('io.metamask.disconnected')).toBe(false)
      expect(core.reconnect).toHaveBeenCalledWith(config, {
        connectors: [metamask],
      })
      expect(core.connect).not.toHaveBeenCalled()
    })

    it('prompts the installed EVM wallet when the silent reconnect yields nothing', async () => {
      const { result } = render()
      await act(async () => {
        await result.current.connect({
          namespace: 'eip155',
          wallet: rabby as never,
        })
      })
      expect(core.connect).toHaveBeenCalledWith(config, { connector: rabby })
    })

    it('opens the sign-up flow through the kit connector without a wallet', async () => {
      const { result } = render()
      await act(async () => {
        await result.current.connect({ namespace: 'eip155' })
      })
      expect(core.connect).toHaveBeenCalledWith(config, {
        connector: kitConnector,
      })
    })

    it('treats a dismissed sign-up as success when an EVM wallet connected inside it', async () => {
      core.connect.mockImplementationOnce(async () => {
        connectEvm(rabby)
        throw new AuthFlowDismissedError()
      })
      const { result } = render()
      await act(async () => {
        await expect(
          result.current.connect({ namespace: 'eip155' }),
        ).resolves.toBeUndefined()
      })
    })

    it('rejects a dismissed sign-up that connected nothing', async () => {
      core.connect.mockRejectedValueOnce(new AuthFlowDismissedError())
      const { result } = render()
      await act(async () => {
        await expect(
          result.current.connect({ namespace: 'eip155' }),
        ).rejects.toBeInstanceOf(AuthFlowDismissedError)
      })
    })

    it('opens the sign-up flow for Solana and resolves once a Solana wallet connects', async () => {
      const { wallet } = solanaWallet('Phantom')
      const { result } = render()
      let pending!: Promise<void>
      act(() => {
        pending = result.current.connect({ namespace: 'solana' })
      })
      expect(store.getState().auth.step).toBe('sign-up')
      await act(async () => {
        await store.getState().solana.connect(wallet)
        store.getState().auth.goToStep(null)
        await pending
      })
      expect(result.current.solana.isConnected).toBe(true)
    })

    it('reopens the Solana sign-up after an embedded login, with a clean history', async () => {
      // A passkey, Google or email login ends at the terminal `authenticated`
      // step and stays there; the Solana sign-up must open from it, and
      // must not leave `authenticated` behind as a back-arrow target.
      store.getState().auth.goToStep('sign-up')
      store.getState().auth.goToStep('authenticated')
      const { result } = render()
      let pending!: Promise<void>
      act(() => {
        pending = result.current.connect({ namespace: 'solana' })
      })
      expect(store.getState().auth.step).toBe('sign-up')
      expect(store.getState().auth.stepHistory).toEqual([])
      await act(async () => {
        store.getState().auth.goToStep(null)
        await expect(pending).rejects.toBeInstanceOf(AuthFlowDismissedError)
      })
    })

    it('ends a lingering authenticated step before the EVM sign-up too', async () => {
      store.getState().auth.goToStep('sign-up')
      store.getState().auth.goToStep('authenticated')
      const { result } = render()
      await act(async () => {
        await result.current.connect({ namespace: 'eip155' })
      })
      expect(store.getState().auth.step).toBeNull()
      expect(core.connect).toHaveBeenCalledWith(config, {
        connector: kitConnector,
      })
    })

    it('refuses to open the Solana sign-up over a flow that is still running', async () => {
      store.getState().auth.goToStep('sign-up')
      const { result } = render()
      await act(async () => {
        await expect(
          result.current.connect({ namespace: 'solana' }),
        ).rejects.toThrow('Auth flow already in progress')
      })
    })

    it('completes an embedded login picked during the Solana sign-up, then rejects as dismissed', async () => {
      const { result } = render()
      let pending!: Promise<void>
      act(() => {
        pending = result.current.connect({ namespace: 'solana' })
      })
      await act(async () => {
        // The passkey, Google and email units end the flow here, with the
        // session created but no wagmi connection yet.
        store.getState().auth.goToStep('authenticated')
        await expect(pending).rejects.toBeInstanceOf(AuthFlowDismissedError)
      })
      expect(core.connect).toHaveBeenCalledWith(config, {
        connector: kitConnector,
      })
    })

    it('still settles the Solana sign-up when completing the embedded login fails', async () => {
      core.connect.mockRejectedValueOnce(new Error('session gone'))
      const { result } = render()
      let pending!: Promise<void>
      act(() => {
        pending = result.current.connect({ namespace: 'solana' })
      })
      await act(async () => {
        store.getState().auth.goToStep('authenticated')
        await expect(pending).rejects.toBeInstanceOf(AuthFlowDismissedError)
      })
    })

    it('rejects the Solana sign-up when the flow closes without a connection', async () => {
      const { result } = render()
      let pending!: Promise<void>
      act(() => {
        pending = result.current.connect({ namespace: 'solana' })
      })
      await act(async () => {
        store.getState().auth.goToStep(null)
        await expect(pending).rejects.toBeInstanceOf(AuthFlowDismissedError)
      })
    })
  })

  describe('disconnect', () => {
    it('disconnects Solana alone, leaving wagmi untouched', async () => {
      const { wallet, disconnect } = solanaWallet('Phantom')
      connectEvm(rabby)
      const { result } = render()
      await act(async () => {
        await result.current.connect({ namespace: 'solana', wallet })
        await result.current.disconnect({ namespace: 'solana' })
      })
      expect(disconnect).toHaveBeenCalled()
      expect(result.current.solana.isConnected).toBe(false)
      expect(core.disconnect).not.toHaveBeenCalled()
      expect(config.state.connections.size).toBe(1)
    })

    it('disconnects the EVM side through wagmi when no wallet is shared', async () => {
      const { wallet } = solanaWallet('Phantom')
      connectEvm(rabby)
      const { result } = render()
      await act(async () => {
        await result.current.connect({ namespace: 'solana', wallet })
        await result.current.disconnect({ namespace: 'eip155' })
      })
      expect(core.disconnect).toHaveBeenCalledTimes(1)
      expect(core.disconnect.mock.calls[0]?.[1]).toMatchObject({
        connector: { uid: 'rb' },
      })
      expect(result.current.solana.isConnected).toBe(true)
    })

    it('does not touch a same-named extension when a Solana WalletConnect session disconnects', async () => {
      // Phantom on a phone, over WalletConnect; the Phantom extension is
      // installed too but never granted anything.
      const { wallet } = solanaWallet('Phantom', 'walletconnect')
      const { result } = render()
      await act(async () => {
        await result.current.connect({ namespace: 'solana', wallet })
      })
      expect(result.current.solana.walletInfo?.source).toBe('walletconnect')
      await act(async () => {
        await result.current.disconnect({ namespace: 'solana' })
      })
      expect(phantomExtension.disconnect).not.toHaveBeenCalled()
      expect(storage.has('app.phantom.disconnected')).toBe(false)
    })

    it('disconnecting both runs Solana first, so the shared connector is revoked once', async () => {
      const { wallet } = solanaWallet('MetaMask')
      connectEvm(metamask)
      const order: string[] = []
      core.disconnect.mockImplementation(async (_config, { connector }) => {
        order.push(`evm:${connector.uid}`)
        config.state.connections.delete(connector.uid)
      })
      const { result } = render()
      await act(async () => {
        await result.current.connect({ namespace: 'solana', wallet })
      })
      const solanaDisconnect = store.getState().solana.disconnect
      store.getState().solana.disconnect = async () => {
        order.push('solana')
        await solanaDisconnect()
      }
      await act(async () => {
        await result.current.disconnect()
      })
      expect(order).toEqual(['solana', 'evm:mm'])
      // MetaMask was still connected during the Solana step, so the dormant
      // scan skipped it; wagmi's disconnect revoked it exactly once.
      expect(core.disconnect).toHaveBeenCalledTimes(1)
    })

    it('detaches the EVM side at wagmi level when the wallet also serves Solana', async () => {
      const { wallet } = solanaWallet('MetaMask')
      connectEvm(metamask)
      const { result } = render()
      await act(async () => {
        await result.current.connect({ namespace: 'solana', wallet })
        await result.current.disconnect({ namespace: 'eip155' })
      })
      // No permission revoke: MetaMask would apply it to the whole site.
      expect(core.disconnect).not.toHaveBeenCalled()
      expect(config.state.connections.size).toBe(0)
      expect(config.state.status).toBe('disconnected')
      expect(storage.get('io.metamask.disconnected')).toBe(true)
      expect(result.current.solana.isConnected).toBe(true)
    })

    it('disconnects an SDK session named like the Solana wallet through wagmi', async () => {
      // `metaMask()`: its own session (a phone over the SDK relay), nothing
      // the MetaMask extension's Solana side shares.
      const sdk: FakeConnector = {
        uid: 'mmsdk',
        id: 'metaMaskSDK',
        name: 'MetaMask',
        type: 'metaMask',
        emitter: fakeEmitter(),
      }
      const { wallet } = solanaWallet('MetaMask')
      connectEvm(sdk)
      const { result } = render()
      await act(async () => {
        await result.current.connect({ namespace: 'solana', wallet })
        await result.current.disconnect({ namespace: 'eip155' })
      })
      expect(core.disconnect).toHaveBeenCalledTimes(1)
      expect(core.disconnect.mock.calls[0]?.[1].connector.uid).toBe('mmsdk')
      expect(result.current.solana.isConnected).toBe(true)
    })

    it('disconnects every EVM connection', async () => {
      connectEvm(rabby)
      connectEvm(metamask)
      const { result } = render()
      await act(async () => {
        await result.current.disconnect({ namespace: 'eip155' })
      })
      expect(core.disconnect).toHaveBeenCalledTimes(2)
    })

    it('finishes every EVM disconnect when one fails, then rethrows the first failure', async () => {
      connectEvm(rabby)
      connectEvm(metamask)
      core.disconnect.mockRejectedValueOnce(new Error('wallet unreachable'))
      const { result } = render()
      await act(async () => {
        await expect(
          result.current.disconnect({ namespace: 'eip155' }),
        ).rejects.toThrow('wallet unreachable')
      })
      expect(core.disconnect).toHaveBeenCalledTimes(2)
    })

    it('disconnects both namespaces by default, without protecting either', async () => {
      const { wallet, disconnect } = solanaWallet('MetaMask')
      connectEvm(metamask)
      const { result } = render()
      await act(async () => {
        await result.current.connect({ namespace: 'solana', wallet })
        await result.current.disconnect()
      })
      expect(core.disconnect).toHaveBeenCalledTimes(1)
      expect(disconnect).toHaveBeenCalled()
      expect(result.current.solana.isConnected).toBe(false)
    })

    it('still clears Solana when the EVM disconnect fails, then rethrows', async () => {
      const { wallet } = solanaWallet('Phantom')
      connectEvm(rabby)
      core.disconnect.mockRejectedValueOnce(new Error('wallet unreachable'))
      const { result } = render()
      await act(async () => {
        await result.current.connect({ namespace: 'solana', wallet })
        await expect(result.current.disconnect()).rejects.toThrow(
          'wallet unreachable',
        )
      })
      expect(result.current.solana.isConnected).toBe(false)
    })
  })
})
