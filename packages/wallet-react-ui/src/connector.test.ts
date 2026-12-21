import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ZeroDevKitConnectorParams } from './connector'
import { zeroDevWallet } from './connector'
import { solanaAdapter } from './kit/solana'
import { solanaDevnet } from './solana/networks'
import type { createStore } from './store'
import { version } from './version.js'

type Provider = {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>
  destroy(): void
}

type KitConnector = {
  connect(params?: { isReconnecting?: boolean }): Promise<unknown>
  setup?(): Promise<void>
  disconnect?(): Promise<void>
  getProvider(): Promise<Provider>
  getKitStore(): ReturnType<typeof createStore>
}

function createMockProvider(): Provider {
  return {
    request: vi.fn().mockResolvedValue('0xhash'),
    destroy: vi.fn(),
  }
}

/** Base setup resolution, overridable per test — the restore-ordering test
 * holds it pending; everything else keeps the default instant resolve. */
const baseSetup = vi.hoisted(() => ({
  impl: () => Promise.resolve(),
}))

/** The params the kit passed to wallet-react's connector. */
const baseParams = vi.hoisted(() => ({ last: undefined as unknown }))

/** The base connector the kit wrapped last, for a test to script. */
const baseConnector = vi.hoisted(() => ({
  last: undefined as
    | ({ connect: ReturnType<typeof vi.fn> } & Record<string, unknown>)
    | undefined,
}))

const errors = vi.hoisted(() => ({
  NotAuthenticatedError: class NotAuthenticatedError extends Error {},
}))

vi.mock('@zerodev/wallet-react', () => ({
  NotAuthenticatedError: errors.NotAuthenticatedError,
  zeroDevWallet: (params: unknown) => {
    baseParams.last = params
    const provider = createMockProvider()
    return () => {
      baseConnector.last = {
        id: 'zerodev-wallet',
        name: 'ZeroDevWallet',
        type: 'injected',
        setup: vi.fn(() => baseSetup.impl()),
        connect: vi.fn(),
        disconnect: vi.fn(),
        getAccounts: vi.fn(),
        getChainId: vi.fn(),
        getProvider: vi.fn().mockResolvedValue(provider),
        isAuthorized: vi.fn(),
        onAccountsChanged: vi.fn(),
        onChainChanged: vi.fn(),
        onDisconnect: vi.fn(),
      }
      return baseConnector.last
    }
  },
}))

function createKitConnector(
  overrides?: Partial<ZeroDevKitConnectorParams>,
): KitConnector {
  const params: ZeroDevKitConnectorParams = {
    projectId: 'test',
    chains: [],
    ...overrides,
  }
  const factory = zeroDevWallet(params)
  return factory({} as never) as unknown as KitConnector
}

describe('connector', () => {
  describe('Solana networks', () => {
    it('keeps `adapters` for the kit store and off the base connector params', () => {
      const connector = createKitConnector({
        adapters: [
          solanaAdapter({
            networks: [solanaDevnet],
            defaultChain: 'solana:devnet',
          }),
        ],
      })
      expect(baseParams.last).not.toHaveProperty('adapters')
      const { solana } = connector.getKitStore().getState()
      expect(solana.chain).toBe('solana:devnet')
      expect(solana.networks).toEqual([solanaDevnet])
    })

    it('defaults to mainnet and devnet, and refuses a bad declaration at config time', () => {
      const connector = createKitConnector()
      expect(connector.getKitStore().getState().solana.chain).toBe(
        'solana:mainnet',
      )
      expect(() =>
        zeroDevWallet({
          projectId: 'test',
          chains: [],
          adapters: [
            solanaAdapter({
              networks: [solanaDevnet],
              defaultChain: 'solana:mainnet',
            }),
          ],
        }),
      ).toThrow(
        '`solana.defaultChain` solana:mainnet is not in `solana.networks`',
      )
    })
  })
  describe('EVM connections at load', () => {
    it("reads wagmi's persisted connections when wagmi invokes the creator", async () => {
      const record = {
        state: {
          connections: new Map([
            ['u1', { connector: { id: 'io.metamask', name: 'MetaMask' } }],
          ]),
        },
      }
      const storage = {
        getItem: vi.fn(async (key: string) =>
          key === 'store' ? record : null,
        ),
      }
      const factory = zeroDevWallet({ projectId: 'test', chains: [] })
      const connector = factory({ storage } as never) as unknown as KitConnector
      // Read inside the creator, before wagmi overwrites the record.
      expect(storage.getItem).toHaveBeenCalledWith('store')
      await expect(
        connector.getKitStore().getState().evmConnectionsAtLoad,
      ).resolves.toEqual([{ id: 'io.metamask', name: 'MetaMask' }])
    })

    it('resolves null without storage', async () => {
      const connector = createKitConnector()
      await expect(
        connector.getKitStore().getState().evmConnectionsAtLoad,
      ).resolves.toBeNull()
    })
  })

  describe('setup', () => {
    it('calls base setup without throwing', async () => {
      const connector = createKitConnector()
      await connector.setup?.()
    })

    // Signing is pinned to background mode — the prompt-mode gate below is
    // disabled. Restore this test when prompt-mode signing is released.
    // it('wraps request by default (prompt is default mode)', async () => {
    //   const connector = createKitConnector()
    //   await connector.setup?.()
    //
    //   const store = connector.getKitStore()
    //   store.getState().setUserConfirmationListenerActive(true)
    //
    //   const provider = await connector.getProvider()
    //
    //   let resolved = false
    //   const requestPromise = provider
    //     .request({
    //       method: 'eth_sendTransaction',
    //       params: [{ to: '0x1' }],
    //     })
    //     .then((result) => {
    //       resolved = true
    //       return result
    //     })
    //
    //   await new Promise((r) => setTimeout(r, 10))
    //   expect(resolved).toBe(false)
    //
    //   store.getState().pendingRequests[0]?.resolve()
    //   await requestPromise
    //   expect(resolved).toBe(true)
    // })

    it('does not wrap request (signing is pinned to background)', async () => {
      const connector = createKitConnector()
      await connector.setup?.()

      const provider = await connector.getProvider()
      const result = await provider.request({
        method: 'eth_sendTransaction',
        params: [{ to: '0x1' }],
      })
      expect(result).toBe('0xhash')
    })
  })

  // Signing is pinned to background mode — the prompt-mode confirmation gate is
  // disabled and not part of this package's public surface. Restore this block
  // when prompt-mode signing is released.
  // describe('signing gate', () => {
  //   it('passes through when listener is not active', async () => {
  //     const connector = createKitConnector({
  //       config: { signing: { mode: 'prompt' } },
  //     })
  //     await connector.setup?.()
  //
  //     const provider = await connector.getProvider()
  //     const result = await provider.request({
  //       method: 'eth_sendTransaction',
  //       params: [{ to: '0x1' }],
  //     })
  //     expect(result).toBe('0xhash')
  //   })
  //
  //   it('passes through for non-signing methods even when listener is active', async () => {
  //     const connector = createKitConnector({
  //       config: { signing: { mode: 'prompt' } },
  //     })
  //     await connector.setup?.()
  //
  //     const store = connector.getKitStore()
  //     store.getState().setUserConfirmationListenerActive(true)
  //
  //     const provider = await connector.getProvider()
  //     const result = await provider.request({ method: 'eth_chainId' })
  //     expect(result).toBe('0xhash')
  //   })
  //
  //   it('gates request when listener is active and method matches', async () => {
  //     const connector = createKitConnector({
  //       config: { signing: { mode: 'prompt' } },
  //     })
  //     await connector.setup?.()
  //
  //     const store = connector.getKitStore()
  //     store.getState().setUserConfirmationListenerActive(true)
  //
  //     const provider = await connector.getProvider()
  //
  //     let resolved = false
  //     const requestPromise = provider
  //       .request({
  //         method: 'eth_sendTransaction',
  //         params: [{ to: '0x1' }],
  //       })
  //       .then((result) => {
  //         resolved = true
  //         return result
  //       })
  //
  //     // Request should be pending
  //     await new Promise((r) => setTimeout(r, 10))
  //     expect(resolved).toBe(false)
  //     expect(store.getState().pendingRequests[0]).not.toBeNull()
  //     expect(store.getState().pendingRequests[0]?.method).toBe(
  //       'eth_sendTransaction',
  //     )
  //
  //     // Confirm — resolve the gate
  //     store.getState().pendingRequests[0]?.resolve()
  //     const result = await requestPromise
  //     expect(resolved).toBe(true)
  //     expect(result).toBe('0xhash')
  //   })
  //
  //   it('rejects request when user rejects', async () => {
  //     const connector = createKitConnector({
  //       config: { signing: { mode: 'prompt' } },
  //     })
  //     await connector.setup?.()
  //
  //     const store = connector.getKitStore()
  //     store.getState().setUserConfirmationListenerActive(true)
  //
  //     const provider = await connector.getProvider()
  //
  //     const requestPromise = provider.request({
  //       method: 'personal_sign',
  //       params: ['0xdata', '0xaddress'],
  //     })
  //
  //     await new Promise((r) => setTimeout(r, 10))
  //     store.getState().pendingRequests[0]?.reject(new Error('User rejected'))
  //
  //     await expect(requestPromise).rejects.toThrow('User rejected')
  //   })
  //
  //   it('respects custom methods list', async () => {
  //     const connector = createKitConnector({
  //       config: {
  //         signing: {
  //           mode: 'prompt',
  //           methods: ['eth_sendTransaction'],
  //         },
  //       },
  //     })
  //     await connector.setup?.()
  //
  //     const store = connector.getKitStore()
  //     store.getState().setUserConfirmationListenerActive(true)
  //
  //     const provider = await connector.getProvider()
  //
  //     // personal_sign is NOT in the custom methods list — should pass through
  //     const result = await provider.request({
  //       method: 'personal_sign',
  //       params: ['0xdata', '0xaddress'],
  //     })
  //     expect(result).toBe('0xhash')
  //     expect(store.getState().pendingRequests).toEqual([])
  //   })
  // })

  describe('getKitStore', () => {
    it('exposes the store', () => {
      const connector = createKitConnector()
      const store = connector.getKitStore()
      expect(store).toBeDefined()
      expect(store.getState().pendingRequests).toEqual([])
    })
  })

  describe('auth integration', () => {
    afterEach(() => {
      window.localStorage.removeItem('zerodev:auth:otpSession')
    })

    it('starts with a null step', () => {
      const connector = createKitConnector()
      const store = connector.getKitStore()

      expect(store.getState().auth.step).toBeNull()
    })

    it('restores a persisted OTP session on setup, not at factory time', async () => {
      window.localStorage.setItem(
        'zerodev:auth:otpSession',
        JSON.stringify({
          otpId: 'otp-stored',
          otpEncryptionTargetBundle: 'bundle-stored',
        }),
      )
      const connector = createKitConnector()
      const store = connector.getKitStore()

      // Factory construction runs on the server too — it must not hydrate.
      expect(store.getState().auth.otpId).toBeNull()

      await connector.setup?.()

      expect(store.getState().auth.otpId).toBe('otp-stored')
      expect(store.getState().auth.otpEncryptionTargetBundle).toBe(
        'bundle-stored',
      )
    })

    it('restores the OTP session synchronously, before base setup settles', async () => {
      window.localStorage.setItem(
        'zerodev:auth:otpSession',
        JSON.stringify({
          otpId: 'otp-stored',
          otpEncryptionTargetBundle: 'bundle-stored',
        }),
      )
      // Hold base setup pending: `Verifying` reads the session in a mount
      // effect that can run while base setup is still in flight, so the
      // restore must not be gated behind it — a gated restore made the
      // magic-link page see an empty session and strip the code.
      let releaseBaseSetup = () => {}
      baseSetup.impl = () =>
        new Promise<void>((resolve) => {
          releaseBaseSetup = resolve
        })
      try {
        const connector = createKitConnector()
        const store = connector.getKitStore()

        const setup = connector.setup?.()

        // No await before this point: the session must already be visible.
        expect(store.getState().auth.otpId).toBe('otp-stored')
        expect(store.getState().auth.otpEncryptionTargetBundle).toBe(
          'bundle-stored',
        )

        releaseBaseSetup()
        await setup
      } finally {
        baseSetup.impl = () => Promise.resolve()
      }
    })

    // The adapter reads `evmConnects` to keep reporting `connecting` while
    // the sign-up sheet's preloaded pairing is pending beside this connect;
    // the base connect after the flow is the moment that preload is stale.
    describe('counts its connect for the EVM status', () => {
      it('through the sign-up flow and the base connect that commits it', async () => {
        const connector = createKitConnector()
        const store = connector.getKitStore()
        const base = baseConnector.last
        if (!base) throw new Error('no base connector')
        base.connect
          .mockRejectedValueOnce(new errors.NotAuthenticatedError())
          .mockResolvedValueOnce({ accounts: [], chainId: 1 })

        const pending = connector.connect()
        expect(store.getState().evmConnects).toBe(1)
        await vi.waitFor(() =>
          expect(store.getState().auth.step).toBe('sign-up'),
        )
        store.getState().auth.goToStep('authenticated')
        // The flow is at its terminal step and the base connect is running.
        expect(store.getState().evmConnects).toBe(1)
        await pending
        expect(base.connect).toHaveBeenCalledTimes(2)
        expect(store.getState().evmConnects).toBe(0)
      })

      it('and releases it when the flow is dismissed', async () => {
        const connector = createKitConnector()
        const store = connector.getKitStore()
        const base = baseConnector.last
        if (!base) throw new Error('no base connector')
        base.connect.mockRejectedValueOnce(new errors.NotAuthenticatedError())

        const pending = connector.connect()
        await vi.waitFor(() =>
          expect(store.getState().auth.step).toBe('sign-up'),
        )
        store.getState().auth.goToStep(null)
        await expect(pending).rejects.toThrow()
        expect(store.getState().evmConnects).toBe(0)
      })

      it('and releases it when the base connect fails outright', async () => {
        const connector = createKitConnector()
        const store = connector.getKitStore()
        const base = baseConnector.last
        if (!base) throw new Error('no base connector')
        base.connect.mockRejectedValueOnce(new Error('no network'))

        await expect(connector.connect()).rejects.toThrow('no network')
        expect(store.getState().evmConnects).toBe(0)
      })
    })

    it('disconnect resets auth state to null step', async () => {
      const connector = createKitConnector()
      const store = connector.getKitStore()

      store.getState().auth.setEmail('test@example.com')
      store.getState().auth.goToStep('email-verification')

      expect(store.getState().auth.email).toBe('test@example.com')
      expect(store.getState().auth.step).toBe('email-verification')

      await connector.disconnect?.()

      expect(store.getState().auth.email).toBeNull()
      expect(store.getState().auth.step).toBeNull()
    })

    // Depends on the prompt-mode signing gate, which is disabled while signing
    // is pinned to background. Restore when prompt-mode signing is released.
    // it('auth state persists across signing operations', async () => {
    //   const authConfig = {
    //     enabledMethods: ['email' as const],
    //   }
    //   const connector = createKitConnector({
    //     config: {
    //       auth: authConfig,
    //       signing: { mode: 'prompt' },
    //     },
    //   })
    //   await connector.setup?.()
    //
    //   const store = connector.getKitStore()
    //   store.getState().auth.setEmail('test@example.com')
    //   store.getState().setUserConfirmationListenerActive(true)
    //
    //   const provider = await connector.getProvider()
    //
    //   const requestPromise = provider.request({
    //     method: 'eth_sendTransaction',
    //     params: [{ to: '0x1' }],
    //   })
    //
    //   // Auth state should still be present during signing gate
    //   expect(store.getState().auth.email).toBe('test@example.com')
    //
    //   // Complete request
    //   await new Promise((r) => setTimeout(r, 10))
    //   store.getState().pendingRequests[0]?.resolve()
    //   await requestPromise
    //
    //   // Auth state should still be present after signing
    //   expect(store.getState().auth.email).toBe('test@example.com')
    // })
  })
})

describe('connector — X-SDK-Version', () => {
  it('reports the kit to wallet-react', () => {
    createKitConnector()
    expect(baseParams.last).toMatchObject({
      sdkVersion: `@zerodev/wallet-react-ui@${version}`,
    })
  })
})
