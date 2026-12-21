import type { CreateConnectorFn } from '@wagmi/core'
import type {
  ZeroDevProvider,
  ZeroDevWalletConnectorParams,
} from '@zerodev/wallet-react'
import {
  zeroDevWallet as baseZeroDevWallet,
  NotAuthenticatedError,
} from '@zerodev/wallet-react'
import { AuthFlowDismissedError } from './auth/utils/isCancellationError.js'
import type { KitAdapterPlugin } from './kit/adapter.js'
import { readEvmConnectionsAtLoad } from './solana/evmAdoptionGuard.js'
import { createStore } from './store.js'
import type { Request, RequestMethod } from './types.js'
import { version } from './version.js'

const DEFAULT_SIGNING_PROMPT_METHODS: RequestMethod[] = [
  'eth_sendTransaction',
  'wallet_sendTransaction',
  'wallet_sendCalls',
  'personal_sign',
  'eth_signTypedData_v4',
]

/** The base connector's params, plus what the kit adds of its own. */
export type ZeroDevKitConnectorParams = ZeroDevWalletConnectorParams & {
  /**
   * The chain adapters the kit composes from, beside the EVM side wagmi
   * provides: `useZeroDevWalletKit()` carries one adapter per entry, and the
   * kit store one slice. Omitted, `[solanaAdapter()]`: Solana with mainnet
   * and devnet, mainnet current. Pass `solanaAdapter({ networks,
   * defaultChain })` to declare the clusters, or an empty list for an
   * EVM-only kit. The Solana sign-up units need the Solana adapter
   * registered.
   */
  adapters?: readonly KitAdapterPlugin[] | undefined
}

function requireUserConfirmation(
  store: ReturnType<typeof createStore>,
  request: Request,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    store.getState().addPendingRequest({
      id: crypto.randomUUID(),
      ...request,
      resolve,
      reject,
    })
  })
}

/**
 * Resolves when the user completes the auth flow (`step === 'authenticated'`),
 * rejects when they dismiss it (`step === null`).
 */
function waitForAuthFlow(store: ReturnType<typeof createStore>): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const unsub = store.subscribe(
      (state) => state.auth.step,
      (step) => {
        if (step === 'authenticated') {
          unsub()
          resolve()
        } else if (step === null) {
          // User dismissed the auth flow (e.g. clicked the TopNav close
          // button) — abort the pending wagmi connect.
          unsub()
          reject(new AuthFlowDismissedError())
        }
      },
    )
  })
}

export function zeroDevWallet(
  params: ZeroDevKitConnectorParams,
): CreateConnectorFn {
  const { adapters, ...baseParams } = params
  const baseFactory = baseZeroDevWallet({
    ...baseParams,
    sdkVersion: params.sdkVersion ?? `@zerodev/wallet-react-ui@${version}`,
  })
  // Each adapter validated its config in its factory, at config time, so a
  // bad declaration fails the app's boot with its message rather than the
  // first signing call.
  const store = createStore({ adapters })

  return (wagmiConfig) => {
    const connector = baseFactory(wagmiConfig)
    // wagmi invokes this while building its connectors, before it creates
    // the store that overwrites the persisted connections: the one window
    // in which the previous page's EVM connections can still be read. The
    // Solana auto-reconnect guard needs them to tell the host's own EVM
    // session apart from a multichain wallet's dormant side.
    store
      .getState()
      .setEvmConnectionsAtLoad(readEvmConnectionsAtLoad(wagmiConfig.storage))

    return {
      ...connector,

      async connect(connectParams) {
        // Counted for the EVM adapter's status for as long as it runs, the
        // sign-up flow and the base connect that commits the login after it
        // included: wagmi reports `connecting` for the whole of it, and the
        // pairing the sheet preloaded may still be pending once the flow
        // has reached its terminal step (see `useEip155Adapter`).
        const { beginEvmConnect, endEvmConnect } = store.getState()
        beginEvmConnect()
        try {
          // Try to connect first. If a session is persisted, base will load
          // it and resolve — no auth UI needed. If not, it throws
          // `NotAuthenticatedError` and we surface SignUp.
          //
          // This avoids forcing every connect to await the base store's init
          // (which `isAuthorized()` deliberately skips for perf — see
          // packages/react/src/core/connector.ts), and avoids flashing the
          // auth UI on first paint when the session hasn't loaded yet.
          try {
            return await connector.connect(connectParams)
          } catch (error) {
            if (
              connectParams?.isReconnecting ||
              !(error instanceof NotAuthenticatedError)
            ) {
              throw error
            }

            if (store.getState().auth.step !== null) {
              throw new Error('Auth flow already in progress')
            }

            store.getState().auth.goToStep('sign-up')
            await waitForAuthFlow(store)
            return await connector.connect(connectParams)
          }
        } finally {
          endEvmConnect()
        }
      },

      async disconnect() {
        await connector.disconnect?.()
        store.getState().auth.reset()
      },

      async setup() {
        // Restore a persisted OTP session BEFORE base setup so an email flow
        // survives a reload. The restore is a synchronous localStorage read;
        // base setup does async work (wallet creation, session validation)
        // that can be slow or fail. Magic-link verification races on this —
        // `Verifying` reads the session once on mount, and gating the restore
        // behind base setup made it see an empty session and strip the code
        // from the URL. Restoring first runs synchronously inside wagmi's
        // createConfig, before any React effect can observe the store.
        if (typeof window !== 'undefined') {
          store.getState().auth.initialize()
        }

        await connector.setup?.()

        // Everything below is browser-only. Skip during SSR — getProvider()
        // touches `window` for EIP-6963 discovery and would crash on the
        // server.
        if (typeof window === 'undefined') return

        // Signing is pinned to background mode: the prompt-mode confirmation UI
        // is not part of this package's public surface, so requests always pass
        // through without gating. The wrapping logic below is retained but
        // unreachable.
        // const signing = params.signing
        const signing = { mode: 'background' } as const
        if (signing.mode === 'background') return

        const methods =
          // (signing?.mode === 'prompt' && signing.methods) ||
          DEFAULT_SIGNING_PROMPT_METHODS

        const provider = (await connector.getProvider()) as ZeroDevProvider
        const baseRequest = provider.request.bind(provider)

        // todo: move Request type to core package and use as the method and params type here
        // then we can remove as RequestMethod and spread in return baseRequest
        provider.request = async ({
          method,
          params: reqParams,
        }: {
          method: string
          params?: unknown[]
        }) => {
          const { userConfirmationListenerActive } = store.getState()
          if (
            userConfirmationListenerActive &&
            methods.includes(method as RequestMethod)
          ) {
            await requireUserConfirmation(store, {
              method: method as RequestMethod,
              params: reqParams,
            } as Request)
          }

          return baseRequest({
            method,
            ...(reqParams && { params: reqParams }),
          })
        }
      },

      getKitStore() {
        return store
      },
    }
  }
}
