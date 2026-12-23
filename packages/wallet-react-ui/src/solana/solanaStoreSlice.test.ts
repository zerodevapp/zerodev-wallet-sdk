/**
 * @vitest-environment happy-dom
 */
import type { WalletAccount } from '@wallet-standard/base'
import type { StandardEventsChangeProperties } from '@wallet-standard/features'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { solanaAdapter } from '../kit/solana'
import { createStore } from '../store'
import { solanaDevnet, solanaMainnet } from './networks'
import type { SolanaStandardWallet } from './types'

const SOL_ADDRESS = '7S3P4HxJpyyigGzodYwHtCxZyUQe9JiBMHyRWXArAaKv'

/** Let a late wallet answer and the handlers behind it run. */
const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}

function account(
  address = SOL_ADDRESS,
  chains: readonly string[] = ['solana:mainnet', 'solana:devnet'],
): WalletAccount {
  return {
    address,
    publicKey: new Uint8Array(32).fill(7),
    chains: chains as WalletAccount['chains'],
    features: ['solana:signTransaction'],
  }
}

/** A minimal Wallet Standard wallet: connect resolves `accounts`, events
 * are captured so a test can fire `change`. */
function fakeWallet(
  name: string,
  accounts: readonly WalletAccount[],
  options: { withEvents?: boolean; withDisconnect?: boolean } = {},
) {
  const connect = vi.fn(async () => ({ accounts }))
  const disconnect = vi.fn(async () => {})
  let listener: ((p: StandardEventsChangeProperties) => void) | null = null
  const off = vi.fn()
  const wallet = {
    version: '1.0.0',
    name,
    icon: 'data:image/svg+xml;base64,',
    chains: ['solana:mainnet', 'solana:devnet'],
    accounts,
    features: {
      'standard:connect': { version: '1.0.0', connect },
      ...(options.withDisconnect !== false && {
        'standard:disconnect': { version: '1.0.0', disconnect },
      }),
      ...(options.withEvents !== false && {
        'standard:events': {
          version: '1.0.0',
          on: (_event: 'change', l: typeof listener) => {
            listener = l
            return off
          },
        },
      }),
    },
  } as unknown as SolanaStandardWallet
  return {
    wallet,
    connect,
    disconnect,
    off,
    /** Fire `change`. Real wallets update their own `accounts` before
     * emitting; pass `partial: true` to model a multichain wallet emitting a
     * list for another namespace without touching the Solana accounts. */
    emitChange: (
      p: StandardEventsChangeProperties,
      { partial = false }: { partial?: boolean } = {},
    ) => {
      if (!partial && p.accounts) {
        ;(wallet as { accounts: readonly WalletAccount[] }).accounts =
          p.accounts
      }
      listener?.(p)
    },
  }
}

beforeEach(() => {
  window.localStorage.clear()
})

describe('solana store slice', () => {
  it('starts on the default chain with the declared networks, and switches within them', () => {
    const store = createStore()
    const { solana } = store.getState()
    expect(solana.networks.map((n) => n.chain)).toEqual([
      'solana:mainnet',
      'solana:devnet',
    ])
    expect(solana.chain).toBe('solana:mainnet')
    solana.switchChain('solana:devnet')
    expect(store.getState().solana.chain).toBe('solana:devnet')
    expect(() => solana.switchChain('solana:testnet')).toThrow(
      'solana:testnet is not among the declared Solana networks (solana:mainnet, solana:devnet)',
    )
    expect(store.getState().solana.chain).toBe('solana:devnet')
  })

  it('takes the declared networks and default chain', () => {
    const own = createStore({
      adapters: [solanaAdapter({ networks: [solanaDevnet, solanaMainnet] })],
    })
    expect(own.getState().solana.chain).toBe('solana:devnet')
    const chosen = createStore({
      adapters: [
        solanaAdapter({
          networks: [solanaDevnet, solanaMainnet],
          defaultChain: 'solana:mainnet',
        }),
      ],
    })
    expect(chosen.getState().solana.chain).toBe('solana:mainnet')
  })

  it('connects, picks the Solana account and remembers the wallet', async () => {
    const store = createStore()
    const evmLooking = account(`0x${'a'.repeat(40)}`, ['eip155:1'])
    const { wallet, connect } = fakeWallet('Phantom', [evmLooking, account()])

    const connection = await store.getState().solana.connect(wallet)

    expect(connect).toHaveBeenCalledWith(undefined)
    expect(connection.address).toBe(SOL_ADDRESS)
    expect(connection.chains).toEqual(['solana:mainnet', 'solana:devnet'])
    expect(connection.source).toBe('standard')
    expect(store.getState().solana.status).toBe('connected')
    expect(store.getState().solana.connection?.wallet).toBe(wallet)
    expect(
      JSON.parse(
        window.localStorage.getItem('zerodev:solana:lastWallet') ?? '',
      ),
    ).toEqual({ name: 'Phantom', source: 'standard' })
  })

  it('rejects a wallet that authorises no Solana account', async () => {
    const store = createStore()
    const { wallet } = fakeWallet('Odd', [
      account(`0x${'b'.repeat(40)}`, ['eip155:1']),
    ])
    await expect(store.getState().solana.connect(wallet)).rejects.toThrow(
      /did not authorise a Solana account/,
    )
    expect(store.getState().solana.status).toBe('disconnected')
    expect(store.getState().solana.connection).toBeNull()
  })

  it('disconnects: clears the slot, forgets the wallet, tells the wallet', async () => {
    const store = createStore()
    const { wallet, disconnect, off } = fakeWallet('Solflare', [account()])
    await store.getState().solana.connect(wallet)

    await store.getState().solana.disconnect()

    expect(store.getState().solana.status).toBe('disconnected')
    expect(store.getState().solana.connection).toBeNull()
    expect(disconnect).toHaveBeenCalledTimes(1)
    expect(off).toHaveBeenCalledTimes(1)
    expect(window.localStorage.getItem('zerodev:solana:lastWallet')).toBeNull()
  })

  it('follows account changes and treats an empty account list as disconnect', async () => {
    const store = createStore()
    const { wallet, emitChange } = fakeWallet('Backpack', [account()])
    await store.getState().solana.connect(wallet)

    const other = 'DRpbCBMxVnDK7maPM5tGv6MvB3v1sRMC86PZ8okm21hy'
    emitChange({ accounts: [account(other)] })
    expect(store.getState().solana.connection?.address).toBe(other)

    emitChange({ accounts: [] })
    expect(store.getState().solana.status).toBe('disconnected')
    expect(store.getState().solana.connection).toBeNull()
  })

  it("ignores a change event carrying only another namespace's accounts", async () => {
    const store = createStore()
    const { wallet, emitChange } = fakeWallet('Phantom', [account()])
    await store.getState().solana.connect(wallet)

    // Phantom emits its EVM account list when the Ethereum side changes.
    emitChange(
      { accounts: [account(`0x${'c'.repeat(40)}`, ['eip155:1'])] },
      { partial: true },
    )

    expect(store.getState().solana.status).toBe('connected')
    expect(store.getState().solana.connection?.address).toBe(SOL_ADDRESS)
  })

  it('disconnects when the wallet drops its Solana account but keeps another namespace', async () => {
    const store = createStore()
    const { wallet, emitChange } = fakeWallet('Phantom', [account()])
    await store.getState().solana.connect(wallet)

    // Solana revoked in the wallet; its EVM account is still authorised.
    emitChange({ accounts: [account(`0x${'c'.repeat(40)}`, ['eip155:1'])] })

    expect(store.getState().solana.status).toBe('disconnected')
    expect(store.getState().solana.connection).toBeNull()
    expect(window.localStorage.length).toBe(0)
  })

  it('restores the last wallet silently, and only that one', async () => {
    const store = createStore()
    window.localStorage.setItem(
      'zerodev:solana:lastWallet',
      JSON.stringify({ name: 'Phantom', source: 'standard' }),
    )
    const phantom = fakeWallet('Phantom', [account()])
    const solflare = fakeWallet('Solflare', [account()])

    await store.getState().solana.restore([solflare.wallet, phantom.wallet])

    expect(phantom.connect).toHaveBeenCalledWith({ silent: true })
    expect(solflare.connect).not.toHaveBeenCalled()
    expect(store.getState().solana.connection?.wallet).toBe(phantom.wallet)
  })

  it('remembers the source and restores only a wallet of that source', async () => {
    const store = createStore()
    const { wallet } = fakeWallet('Phantom', [account()])
    await store.getState().solana.connect(wallet)
    expect(
      JSON.parse(
        window.localStorage.getItem('zerodev:solana:lastWallet') ?? '',
      ),
    ).toEqual({ name: 'Phantom', source: 'standard' })

    const again = createStore()
    await again.getState().solana.restore([wallet])
    expect(again.getState().solana.connection?.source).toBe('standard')
  })

  it('restore is a no-op without a stored wallet or when it is absent', async () => {
    const store = createStore()
    const phantom = fakeWallet('Phantom', [account()])
    await store.getState().solana.restore([phantom.wallet])
    expect(phantom.connect).not.toHaveBeenCalled()

    window.localStorage.setItem('zerodev:solana:lastWallet', 'Solflare')
    await store.getState().solana.restore([phantom.wallet])
    expect(phantom.connect).not.toHaveBeenCalled()
    expect(store.getState().solana.status).toBe('disconnected')
  })

  it('restores from the earlier bare-name format and rewrites it as a record', async () => {
    const store = createStore()
    window.localStorage.setItem('zerodev:solana:lastWallet', 'Phantom')
    const phantom = fakeWallet('Phantom', [account()])

    await store.getState().solana.restore([phantom.wallet])
    expect(phantom.connect).toHaveBeenCalledWith({ silent: true })
    expect(store.getState().solana.status).toBe('connected')
    expect(
      JSON.parse(
        window.localStorage.getItem('zerodev:solana:lastWallet') ?? '',
      ),
    ).toEqual({ name: 'Phantom', source: 'standard' })
  })

  it('settles the restore on every exit except a saved wallet that has not announced', async () => {
    const store = createStore()
    const phantom = fakeWallet('Phantom', [account()])
    expect(store.getState().solana.restoreSettled).toBe(false)
    // Nothing stored.
    await expect(
      store.getState().solana.restore([phantom.wallet]),
    ).resolves.toBe('nothing-saved')
    expect(store.getState().solana.restoreSettled).toBe(true)

    const absent = createStore()
    window.localStorage.setItem(
      'zerodev:solana:lastWallet',
      JSON.stringify({ name: 'Phantom', source: 'standard' }),
    )
    // The wallet may still register (late announce, SSR hydration): the
    // caller decides when to give up, so this does not settle.
    await expect(absent.getState().solana.restore([])).resolves.toBe(
      'wallet-absent',
    )
    expect(absent.getState().solana.restoreSettled).toBe(false)
    expect(absent.getState().solana.status).toBe('disconnected')

    const found = createStore()
    await expect(
      found.getState().solana.restore([phantom.wallet]),
    ).resolves.toBe('attempted')
    expect(found.getState().solana.restoreSettled).toBe(true)
    expect(found.getState().solana.status).toBe('connected')
  })

  it('a disconnect while a connect is pending makes the late answer stale', async () => {
    const store = createStore()
    const phantom = fakeWallet('Phantom', [account()], { withDisconnect: true })
    let answer!: () => void
    phantom.connect.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = () => resolve({ accounts: [account()] })
        }),
    )
    const pending = store.getState().solana.connect(phantom.wallet)
    // Logout while the wallet is still answering (a silent restore, say).
    await store.getState().solana.disconnect()
    answer()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    // The session the late answer made is ended; nothing lands or persists.
    expect(phantom.disconnect).toHaveBeenCalled()
    expect(store.getState().solana.status).toBe('disconnected')
    expect(store.getState().solana.connection).toBeNull()
    expect(window.localStorage.getItem('zerodev:solana:lastWallet')).toBeNull()
  })

  it('a newer connect for the same wallet keeps its session when the older answer lands last', async () => {
    const store = createStore()
    const phantom = fakeWallet('Phantom', [account()], { withDisconnect: true })
    let answerFirst!: () => void
    phantom.connect.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answerFirst = () => resolve({ accounts: [account()] })
        }),
    )
    const first = store.getState().solana.connect(phantom.wallet)
    // A second click lands while the first prompt is open; the wallet
    // answers it first.
    await store.getState().solana.connect(phantom.wallet)
    expect(store.getState().solana.status).toBe('connected')
    answerFirst()
    await expect(first).rejects.toMatchObject({ name: 'AbortError' })
    // The stale answer is dropped without a wallet-wide disconnect, which
    // would have ended the newer session too.
    expect(phantom.disconnect).not.toHaveBeenCalled()
    expect(store.getState().solana.status).toBe('connected')
    expect(store.getState().solana.connection?.wallet.name).toBe('Phantom')
    expect(window.localStorage.getItem('zerodev:solana:lastWallet')).toContain(
      'Phantom',
    )
  })

  it('a newer connect for another wallet still ends the stale session', async () => {
    const store = createStore()
    const phantom = fakeWallet('Phantom', [account()], { withDisconnect: true })
    const solflare = fakeWallet('Solflare', [account()])
    let answerFirst!: () => void
    phantom.connect.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answerFirst = () => resolve({ accounts: [account()] })
        }),
    )
    const first = store.getState().solana.connect(phantom.wallet)
    await store.getState().solana.connect(solflare.wallet)
    answerFirst()
    await expect(first).rejects.toMatchObject({ name: 'AbortError' })
    expect(phantom.disconnect).toHaveBeenCalled()
    expect(store.getState().solana.connection?.wallet.name).toBe('Solflare')
  })

  it('settleRestore ends a restore that cannot be attempted', () => {
    const store = createStore()
    store.getState().solana.settleRestore()
    expect(store.getState().solana.restoreSettled).toBe(true)
  })

  it('refuses a connect whose signal was aborted before the wallet answered', async () => {
    const store = createStore()
    const phantom = fakeWallet('Phantom', [account()], { withDisconnect: true })
    let answer!: () => void
    phantom.connect.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = () => resolve({ accounts: [account()] })
        }),
    )
    const controller = new AbortController()
    const pending = store
      .getState()
      .solana.connect(phantom.wallet, { signal: controller.signal })
    expect(store.getState().solana.status).toBe('connecting')

    controller.abort()
    // The attempt ends on the abort, not on the wallet's answer: a
    // WalletConnect proposal answers only when it expires, minutes later,
    // and the slot must not read `connecting` until then.
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(store.getState().solana.status).toBe('disconnected')
    expect(phantom.disconnect).not.toHaveBeenCalled()

    answer()
    await flush()
    // The session the wallet made is ended; nothing is committed or stored.
    expect(phantom.disconnect).toHaveBeenCalled()
    expect(store.getState().solana.status).toBe('disconnected')
    expect(store.getState().solana.connection).toBeNull()
    expect(window.localStorage.getItem('zerodev:solana:lastWallet')).toBeNull()
  })

  it('keeps a connection the wallet answered just before the signal aborted', async () => {
    const store = createStore()
    const phantom = fakeWallet('Phantom', [account()], { withDisconnect: true })
    let answer!: () => void
    phantom.connect.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = () => resolve({ accounts: [account()] })
        }),
    )
    const controller = new AbortController()
    const pending = store
      .getState()
      .solana.connect(phantom.wallet, { signal: controller.signal })

    // The wallet answers; the abort lands one microtask later, after the
    // attempt has won and before its connect settles.
    answer()
    await Promise.resolve()
    controller.abort()

    await expect(pending).resolves.toMatchObject({ address: SOL_ADDRESS })
    await flush()
    expect(phantom.disconnect).not.toHaveBeenCalled()
    expect(store.getState().solana.status).toBe('connected')
    expect(store.getState().solana.connection?.address).toBe(SOL_ADDRESS)
  })

  it('keeps the previous connection when an aborted attempt ends', async () => {
    const store = createStore()
    const phantom = fakeWallet('Phantom', [account()])
    await store.getState().solana.connect(phantom.wallet)
    expect(store.getState().solana.status).toBe('connected')

    const walletConnect = fakeWallet('WalletConnect', [account()], {
      withDisconnect: true,
    })
    walletConnect.connect.mockImplementationOnce(() => new Promise(() => {}))
    const controller = new AbortController()
    const pending = store
      .getState()
      .solana.connect(walletConnect.wallet, { signal: controller.signal })
    expect(store.getState().solana.status).toBe('connecting')

    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(store.getState().solana.status).toBe('connected')
    expect(store.getState().solana.connection?.wallet).toBe(phantom.wallet)
  })

  it('lets a new connect on the same wallet keep the session a late answer made', async () => {
    const store = createStore()
    const phantom = fakeWallet('Phantom', [account()], { withDisconnect: true })
    let answer!: () => void
    phantom.connect.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = () => resolve({ accounts: [account()] })
        }),
    )
    const controller = new AbortController()
    const first = store
      .getState()
      .solana.connect(phantom.wallet, { signal: controller.signal })
    controller.abort()
    await expect(first).rejects.toMatchObject({ name: 'AbortError' })

    // The sheet is reopened: a second attempt on the same wallet connects.
    await store.getState().solana.connect(phantom.wallet)
    expect(store.getState().solana.status).toBe('connected')

    // The first proposal's answer arrives: the wallet's disconnect is
    // wallet-wide, so it must not be sent, or the second session dies too.
    answer()
    await flush()
    expect(phantom.disconnect).not.toHaveBeenCalled()
    expect(store.getState().solana.status).toBe('connected')
  })

  it('swallows a failed silent restore', async () => {
    const store = createStore()
    window.localStorage.setItem(
      'zerodev:solana:lastWallet',
      JSON.stringify({ name: 'Phantom', source: 'standard' }),
    )
    const phantom = fakeWallet('Phantom', [account()])
    phantom.connect.mockRejectedValueOnce(new Error('not authorised'))

    await expect(
      store.getState().solana.restore([phantom.wallet]),
    ).resolves.toBe('attempted')
    expect(store.getState().solana.status).toBe('disconnected')
  })
})
