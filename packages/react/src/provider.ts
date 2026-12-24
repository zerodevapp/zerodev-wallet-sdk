import type { KernelSmartAccountImplementation } from '@zerodev/sdk'
import { normalizeTimestamp } from '@zerodev/wallet-core'
import { Provider } from 'ox'
import type { Chain, LocalAccount } from 'viem'
import type { SmartAccount } from 'viem/account-abstraction'
import type { ConnectorCoreParams, WalletMode } from './core/connector.js'
import { NotAuthenticatedError } from './errors.js'
import { createPermissionContext } from './permissions/createPermissionContext.js'
import {
  type Erc7715GrantPermissionsRequest,
  type Erc7715GrantPermissionsResponse,
  fromErc7715Request,
} from './permissions/erc7715.js'
import {
  classifyGrant,
  readGrantChainState,
} from './permissions/grantStatus.js'
import { revokePermissionContext } from './permissions/revokePermission.js'
import type { createZeroDevWalletStore } from './store.js'

const SESSION_WARNING_THRESHOLD_MS = 60 * 1000 // 1 minute before expiry

type Signer = SmartAccount<KernelSmartAccountImplementation> | LocalAccount

type WalletCall = {
  to?: `0x${string}`
  value?: `0x${string}`
  data?: `0x${string}`
}

/**
 * Pick the right signer for `personal_sign` / `eth_signTypedData_v4`.
 *
 * - `'EOA'`: always the raw EOA.
 * - `'7702'`: prefer the kernel, but fall back to the EOA when the kernel
 *   isn't deployed yet. This is safe in 7702 because the EOA address equals
 *   the kernel address, so dapps verify the signature against the same
 *   `0x…` regardless of delegation state.
 * - `'4337'`: always use the kernel account. The kernel address differs
 *   from the EOA, so a raw EOA signature would never validate against it.
 *   When the kernel isn't deployed yet, `@zerodev/sdk` wraps the signature
 *   in ERC-6492 so dapps can verify against the counterfactual address.
 */
async function signerForActiveChain(
  state: ReturnType<ReturnType<typeof createZeroDevWalletStore>['getState']>,
  activeChainId: number,
  mode: WalletMode,
): Promise<Signer | null> {
  if (mode === 'EOA') return state.eoaAccount

  const kernelAccount = state.kernelAccounts.get(activeChainId)
  if (mode === '4337') return kernelAccount ?? null

  // 7702: EOA-vs-kernel pre-deployment doesn't matter for verification.
  if (
    kernelAccount &&
    'isDeployed' in kernelAccount &&
    !(await kernelAccount.isDeployed())
  ) {
    return state.eoaAccount
  }
  return kernelAccount ?? state.eoaAccount ?? null
}

type CreateProviderParams = {
  store: ReturnType<typeof createZeroDevWalletStore>
  config: ConnectorCoreParams
  chains: Chain[]
  switchChain?: (chainId: number) => Promise<void>
}

export type ZeroDevProvider = ReturnType<typeof Provider.createEmitter> & {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>
  destroy(): void
}

export function createProvider({
  store,
  config,
  switchChain,
}: CreateProviderParams): ZeroDevProvider {
  // Mirrors the default in `connector.ts` — keep these in sync.
  const mode: WalletMode = config.mode ?? '7702'
  const emitter = Provider.createEmitter()
  let sessionRefreshTimer: ReturnType<typeof setTimeout> | null = null
  let refreshPromise: Promise<void> | null = null

  // Session auto-refresh logic
  const scheduleSessionRefresh = () => {
    if (config.autoRefreshSession === false) return

    const state = store.getState()
    if (!state.session || !state.wallet) return

    const expiryMs = normalizeTimestamp(state.session.expiry)
    const now = Date.now()
    const timeUntilExpiry = expiryMs - now

    if (timeUntilExpiry <= 0) {
      // Session already expired — e.g. the tab was backgrounded across expiry so
      // the pre-expiry refresh timer never fired. Drop the dead session so the
      // app re-authenticates instead of hammering the backend with the expired
      // key (DPL-662). Mirrors the refresh-failure path below.
      store.getState().clear()
      return
    }

    // Clear existing timer
    if (sessionRefreshTimer) {
      clearTimeout(sessionRefreshTimer)
      sessionRefreshTimer = null
    }

    const threshold =
      config.sessionWarningThreshold ?? SESSION_WARNING_THRESHOLD_MS
    const refreshAt = expiryMs - threshold
    const timeUntilRefresh = refreshAt - now

    if (timeUntilRefresh <= 0) {
      console.log('Session expiring soon, refreshing immediately...')
      refreshSessionNow()
    } else {
      console.log(`Scheduling session refresh in ${timeUntilRefresh}ms`)
      sessionRefreshTimer = setTimeout(() => {
        refreshSessionNow()
      }, timeUntilRefresh)
    }
  }

  const refreshSessionNow = async (): Promise<void> => {
    if (refreshPromise) return refreshPromise

    const state = store.getState()
    if (!state.wallet || !state.session) return

    const wallet = state.wallet
    const session = state.session
    if (normalizeTimestamp(session.expiry) <= Date.now()) {
      store.getState().clear()
      return
    }

    refreshPromise = (async () => {
      console.log('Auto-refreshing session...')
      store.getState().setIsExpiring(true)

      try {
        const newSession = await wallet.refreshSession(session.id)
        if (store.getState().session?.id !== session.id) return
        // Another tab refreshed first and core handed back its session. If that
        // tab signed in to a different account, drop this tab's state locally;
        // logout() here would revoke the other tab's live key.
        if (
          newSession &&
          (newSession.organizationId !== session.organizationId ||
            newSession.userId !== session.userId)
        ) {
          store.getState().clear()
          return
        }
        console.log('Session refreshed successfully')
        store.getState().setSession(newSession || null)
        store.getState().setIsExpiring(false)
      } catch (err) {
        console.error('Session refresh failed:', err)
        if (store.getState().session?.id !== session.id) return
        store.getState().setIsExpiring(false)

        // Duck-typed on `status` rather than `err instanceof RestRequestError`:
        // RestRequestError is internal to @zerodev/wallet-core (not in its
        // public entry, see utils/query.ts), so an instanceof check here would
        // require a deep import.
        if (
          typeof err === 'object' &&
          err !== null &&
          'status' in err &&
          err.status === 401
        ) {
          try {
            await wallet.logout()
            store.getState().clear()
            return
          } catch (logoutError) {
            console.error('Failed to clear rejected session:', logoutError)
          }
        }

        const timeRemaining = normalizeTimestamp(session.expiry) - Date.now()
        if (timeRemaining <= 0) {
          store.getState().clear()
          return
        }
        // A temporary backend/network failure must not discard a still-valid
        // identity. Retry without recursively re-entering the warning window.
        sessionRefreshTimer = setTimeout(
          () => refreshSessionNow(),
          Math.min(5_000, timeRemaining),
        )
      }
    })().finally(() => {
      refreshPromise = null
    })

    return refreshPromise
  }

  // Subscribe to session changes
  const unsubscribe = store.subscribe(
    (state) => state.session,
    () => {
      scheduleSessionRefresh()
    },
  )

  // The setTimeout above only runs while the tab is open, so a session that
  // lapses while backgrounded is never caught by it. Re-evaluate whenever the
  // tab becomes visible again: refresh if still valid, drop if already expired
  // (DPL-662).
  const onVisibilityChange = () => {
    if (document.visibilityState !== 'visible') return
    scheduleSessionRefresh()
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange)
  }

  // Schedule initial refresh if session exists
  const initialSession = store.getState().session
  if (initialSession) {
    scheduleSessionRefresh()
  }

  return {
    ...emitter,

    destroy() {
      // Cleanup timer, subscription, and visibility listener
      if (sessionRefreshTimer) {
        clearTimeout(sessionRefreshTimer)
        sessionRefreshTimer = null
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange)
      }
      unsubscribe()
    },

    async request({ method, params }: { method: string; params?: any[] }) {
      const state = store.getState()
      const activeChainId = state.activeChainId
      if (!activeChainId) {
        throw new Error('No active chain')
      }

      const accountAddressForChain = (
        chainId: number,
      ): `0x${string}` | undefined => {
        if (mode === '4337') {
          return state.kernelAccounts.get(chainId)?.address
        }
        return state.eoaAccount?.address
      }

      const validateFromAddress = (
        chainId: number,
        from?: `0x${string}`,
      ): void => {
        if (!from) return

        const expectedFrom = accountAddressForChain(chainId)
        if (!expectedFrom) return

        if (from.toLowerCase() !== expectedFrom.toLowerCase()) {
          throw new Error(
            `Invalid from address: expected ${expectedFrom}, got ${from}`,
          )
        }
      }

      switch (method) {
        case 'eth_accounts': {
          const addr = accountAddressForChain(activeChainId)
          return addr ? [addr] : []
        }

        case 'eth_requestAccounts': {
          const addr = accountAddressForChain(activeChainId)
          if (!addr) throw new NotAuthenticatedError()
          return [addr]
        }

        case 'eth_chainId': {
          return `0x${activeChainId.toString(16)}`
        }

        case 'wallet_sendTransaction':
        case 'eth_sendTransaction': {
          if (!params || params.length === 0) {
            throw new Error('Missing transaction parameters')
          }

          const [tx] = params
          const chainId = tx.chainId ? parseInt(tx.chainId, 16) : activeChainId
          validateFromAddress(chainId, tx.from)

          // EOA mode: send via plain RPC (no bundler, no sponsorship).
          if (mode === 'EOA') {
            const walletClient = store.getState().walletClients.get(chainId)
            if (!walletClient) {
              throw new Error(`No wallet client for chain ${chainId}`)
            }
            return await walletClient.sendTransaction({
              to: tx.to,
              ...(tx.value && { value: BigInt(tx.value) }),
              ...(tx.data && { data: tx.data }),
            })
          }

          // 4337 / 7702: route through the kernel client. The first 4337
          // tx deploys the smart account via factory; 7702 wraps in a
          // userOp signed by the EOA's delegated kernel.
          const kernelClient = store.getState().kernelClients.get(chainId)
          if (!kernelClient) {
            throw new Error(`No kernel client for chain ${chainId}`)
          }
          return await kernelClient.sendTransaction({
            calls: [
              {
                to: tx.to,
                value: tx.value ? BigInt(tx.value) : 0n,
                data: tx.data || '0x',
              },
            ],
          })
        }

        case 'wallet_sendCalls': {
          if (!params || params.length === 0) {
            throw new Error('Missing call parameters')
          }

          const [request] = params
          const chainId = request.chainId
            ? parseInt(request.chainId, 16)
            : activeChainId
          validateFromAddress(chainId, request.from)

          if (mode === 'EOA') {
            throw new Error('wallet_sendCalls is not supported in EOA mode')
          }

          if (!Array.isArray(request.calls) || request.calls.length === 0) {
            throw new Error('Missing calls')
          }

          const kernelClient = store.getState().kernelClients.get(chainId)
          if (!kernelClient) {
            throw new Error(`No kernel client for chain ${chainId}`)
          }

          // EIP-5792 is async by design: return the bundle ID immediately,
          // dapps poll wallet_getCallsStatus. The userOp hash is the ID.
          const userOpHash = await kernelClient.sendUserOperation({
            calls: request.calls.map((call: WalletCall) => ({
              ...(call.to && { to: call.to }),
              value:
                call.value && call.value !== '0x' ? BigInt(call.value) : 0n,
              data: call.data || '0x',
            })),
          })
          return { id: `${userOpHash}:${chainId}` }
        }

        // ERC-7715: let a session key (e.g. a server wallet) act on the
        // user's smart account within limits. Keyless: only the key's address
        // is installed, and the returned context holds no private key.
        case 'wallet_grantPermissions': {
          if (mode === 'EOA') {
            throw new Error(
              'wallet_grantPermissions needs a smart account; the connector is in EOA mode',
            )
          }
          const [request] = (params ?? []) as [Erc7715GrantPermissionsRequest]
          if (!request) throw new Error('Missing permissions request')
          const grant = fromErc7715Request(request)
          const chainId = grant.chainId ?? activeChainId
          const owner = state.eoaAccount
          if (!owner) throw new NotAuthenticatedError()
          const kernelAccount = state.kernelAccounts.get(chainId)
          if (!kernelAccount) {
            throw new Error(
              `No smart account for chain ${chainId}; switch to it first`,
            )
          }

          const { permissionsContext, account, permissionId, enableNonce } =
            await createPermissionContext({
              client: kernelAccount.client,
              owner,
              mode,
              params: grant,
            })
          store.getState().addGrant({
            permissionsContext,
            account,
            chainId,
            expiry: request.expiry,
            permissionId,
            enableNonce,
            request,
            grantedAt: Date.now(),
          })
          return {
            expiry: request.expiry,
            grantedPermissions: request.permissions,
            permissionsContext,
            signerData: { submitToAddress: account },
            chainId: `0x${chainId.toString(16)}`,
          } satisfies Erc7715GrantPermissionsResponse
        }

        // ERC-7715: make a granted permission unusable, on-chain, from the
        // user's account. Works whatever the session key's holder does.
        case 'wallet_revokeExecutionPermission': {
          if (mode === 'EOA') {
            throw new Error(
              'wallet_revokeExecutionPermission needs a smart account; the connector is in EOA mode',
            )
          }
          const [request] = (params ?? []) as [
            { permissionContext?: string; chainId?: `0x${string}` },
          ]
          if (!request?.permissionContext) {
            throw new Error('Missing permissionContext')
          }
          const chainId = request.chainId
            ? Number.parseInt(request.chainId, 16)
            : activeChainId
          const kernelClient = store.getState().kernelClients.get(chainId)
          if (!kernelClient) {
            throw new Error(`No kernel client for chain ${chainId}`)
          }
          const result = await revokePermissionContext(
            kernelClient,
            request.permissionContext,
          )
          store.getState().removeGrant(request.permissionContext)
          return result
        }

        // ERC-7715: permissions this wallet granted that can still be used,
        // checked against the chain. Grants made on another device are not
        // listed: the record is local.
        case 'wallet_getGrantedExecutionPermissions': {
          const current = store.getState()
          const accounts = new Set(
            [
              current.eoaAccount?.address,
              ...[...current.kernelAccounts.values()].map((a) => a.address),
            ]
              .filter((a): a is `0x${string}` => Boolean(a))
              .map((a) => a.toLowerCase()),
          )
          const now = Math.floor(Date.now() / 1000)
          const results = await Promise.all(
            current.grants
              .filter((g) => accounts.has(g.account.toLowerCase()))
              .map(async (g) => {
                const kernelAccount = current.kernelAccounts.get(g.chainId)
                if (!kernelAccount) return null
                const status = classifyGrant(
                  g,
                  await readGrantChainState(kernelAccount.client, g),
                  now,
                )
                if (status !== 'active' && status !== 'pending') {
                  current.removeGrant(g.permissionsContext)
                  return null
                }
                return {
                  ...g.request,
                  chainId: `0x${g.chainId.toString(16)}`,
                  permissionsContext: g.permissionsContext,
                  signerData: { submitToAddress: g.account },
                  status,
                  grantedAt: g.grantedAt,
                }
              }),
          )
          return results.filter(Boolean)
        }

        case 'wallet_getCallsStatus': {
          if (!params || params.length === 0) {
            throw new Error('Missing call bundle id')
          }

          const [rawId] = params
          const [hash, encodedChainId] = rawId.split(':')
          const chainId = encodedChainId
            ? Number(encodedChainId)
            : activeChainId
          const kernelClient = store.getState().kernelClients.get(chainId)
          if (!kernelClient) {
            throw new Error(`No kernel client for chain ${chainId}`)
          }

          const receipt = await kernelClient
            .getUserOperationReceipt({ hash })
            .catch(() => null)
          if (!receipt) {
            return { version: '2.0.0', atomic: true, status: 100, receipts: [] }
          }

          // viem's getCallsStatus decoder expects RPC-hex receipts (it runs
          // hexToBigInt on blockNumber/gasUsed), but the bundler client
          // returns parsed bigint fields — re-encode them.
          const r = receipt.receipt
          return {
            version: '2.0.0',
            atomic: true,
            chainId: `0x${chainId.toString(16)}`,
            status: receipt.success ? 200 : 500,
            receipts: [
              {
                transactionHash: r.transactionHash,
                blockHash: r.blockHash,
                blockNumber: `0x${r.blockNumber.toString(16)}`,
                gasUsed: `0x${r.gasUsed.toString(16)}`,
                status: r.status === 'success' ? '0x1' : '0x0',
                // receipt.logs is scoped to this userOp — r.logs would leak
                // logs from other userOps bundled into the same transaction.
                logs: receipt.logs.map((log) => ({
                  address: log.address,
                  topics: log.topics,
                  data: log.data,
                })),
              },
            ],
          }
        }

        case 'wallet_getCapabilities': {
          const [, requestedChainIds] = params || []
          const chains: string[] = requestedChainIds ?? [
            `0x${activeChainId.toString(16)}`,
          ]
          // Sponsorship is project-level (dashboard policies / Ultra Relay),
          // so we intentionally do not declare or honor dapp-supplied
          // paymasterService.
          const atomic =
            mode === 'EOA' ? { status: 'unsupported' } : { status: 'supported' }
          // ERC-7715 discovery: what wallet_grantPermissions accepts.
          const permissions =
            mode === 'EOA'
              ? undefined
              : {
                  supported: true,
                  signerTypes: ['account'],
                  permissionTypes: ['contract-call', 'zerodev-sudo'],
                  policyTypes: ['zerodev-arg-rules'],
                  revoke: true,
                  listGranted: true,
                }
          return Object.fromEntries(
            chains.map((cid) => [
              cid,
              { atomic, ...(permissions && { permissions }) },
            ]),
          )
        }

        case 'personal_sign': {
          if (!params || params.length < 2) {
            throw new Error('Missing sign parameters')
          }

          const [message, address] = params
          validateFromAddress(activeChainId, address)
          const account = await signerForActiveChain(state, activeChainId, mode)
          if (!account) throw new NotAuthenticatedError()

          return await account.signMessage({
            message: { raw: message as `0x${string}` },
          })
        }

        case 'eth_signTypedData_v4': {
          if (!params || params.length < 2) {
            throw new Error('Missing typed data parameters')
          }

          const [address, typedDataJson] = params
          validateFromAddress(activeChainId, address)
          const account = await signerForActiveChain(state, activeChainId, mode)
          if (!account) throw new NotAuthenticatedError()

          const typedData = JSON.parse(typedDataJson)
          return await account.signTypedData(typedData)
        }

        case 'wallet_switchEthereumChain': {
          if (!params || params.length === 0) {
            throw new Error('Missing chain parameter')
          }

          const [{ chainId }] = params
          const chainId_number = parseInt(chainId, 16)
          if (
            !config.chains.some((candidate) => candidate.id === chainId_number)
          ) {
            throw new Error(`Chain ${chainId_number} not found in config`)
          }
          if (!switchChain) {
            throw new Error('Chain switching is not configured')
          }
          await switchChain(chainId_number)

          // Emit chainChanged event
          emitter.emit('chainChanged', chainId)

          return null
        }

        default:
          throw new Error(`Method not supported: ${method}`)
      }
    },
  }
}
