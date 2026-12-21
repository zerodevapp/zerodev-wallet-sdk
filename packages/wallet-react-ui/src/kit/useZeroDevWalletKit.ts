import { useMemo } from 'react'
import { useConfig } from 'wagmi'
import { useStore } from 'zustand'
import { useKitStore } from '../shared/hooks/useKitStore.js'
import {
  anyAdapterConnected,
  pluginFor,
  unregisteredAdapterError,
  useAdapter,
} from './adapter.js'
import { connectEvm, disconnectEvm, useEip155Adapter } from './eip155.js'
import type { AdapterContext } from './shared.js'
import type {
  KitAdapter,
  KitConnectRequest,
  KitDisconnectParams,
  KitNamespace,
  ZeroDevWalletKit,
  ZeroDevWalletKitOptions,
} from './types.js'

/**
 * The host-facing view of the kit. Every namespace is an adapter with the
 * same core members (`status`, `address`, `wallets`, `connect`,
 * `disconnect`, …) and its own implementation behind them: EVM is wagmi
 * read directly (`eip155.ts`); every other namespace is a registered
 * adapter (`zeroDevWallet({ adapters })`, Solana by default) built through
 * the chain adapter contract (`adapter.ts`). Pick one with `namespace`, or
 * omit it for all of them side by side plus the cross-namespace
 * `connect({ namespace, … })` and `disconnect({ namespace? })`.
 *
 * Every adapter's hooks run on every render whichever namespace is picked:
 * the selection is on their results, never on the hook calls. The registry
 * is fixed for the life of the store, so the hooks run in the same order
 * every render.
 *
 * EVM stays wagmi underneath (chains, balances, signing go through wagmi as
 * before); Solana signs through the adapter itself (`kit.solana.signMessage`
 * and friends, relayed to the wallet). Requires the `zeroDevWallet`
 * connector on the wagmi config.
 */
// The namespace overload comes first, and the all-namespaces one refuses a
// `namespace` outright: overloads resolve in order and a variable (not a
// fresh literal) gets no excess-property check, so with the order reversed
// `{ namespace: 'solana' as const, ... }` held in a variable would type as
// the full kit while the runtime returns one adapter. A variable whose
// `namespace` widened to `string` matches neither overload and fails at the
// call, where the fix (`as const`) is, instead of at runtime.
export function useZeroDevWalletKit<NS extends KitNamespace>(
  options: ZeroDevWalletKitOptions & { namespace: NS },
): KitAdapter<NS>
export function useZeroDevWalletKit(
  options?: ZeroDevWalletKitOptions & { namespace?: undefined },
): ZeroDevWalletKit
export function useZeroDevWalletKit(
  options: ZeroDevWalletKitOptions & {
    namespace?: KitNamespace | undefined
  } = {},
): ZeroDevWalletKit | KitAdapter<KitNamespace> {
  const { namespace, reconnectOnMount = true } = options
  const store = useKitStore()
  const config = useConfig()
  const ctx = useMemo(
    (): AdapterContext => ({ store, config }),
    [store, config],
  )
  const adapters = useStore(store, (s) => s.adapters)

  const eip155 = useEip155Adapter(ctx)
  const registered: Partial<Record<KitNamespace, KitAdapter<KitNamespace>>> = {}
  for (const plugin of adapters) {
    const ns = plugin.definition.namespace
    // biome-ignore lint/correctness/useHookAtTopLevel: the registry is fixed for the life of the store, so this runs the same hooks in the same order on every render
    registered[ns] = useAdapter(plugin.definition, ctx, {
      // A view of one other namespace has no session of this one to restore.
      restore:
        reconnectOnMount && (namespace === undefined || namespace === ns),
    })
  }

  const kit = useMemo((): ZeroDevWalletKit => {
    const all = Object.values(registered)
    return {
      ...registered,
      eip155,
      isConnected: eip155.isConnected || all.some((a) => a.isConnected),
      isReconnecting:
        eip155.isReconnecting || all.some((a) => a.isReconnecting),
      // Async so an unregistered namespace rejects rather than throws.
      connect: async (request: KitConnectRequest) =>
        request.namespace === 'eip155'
          ? connectEvm(ctx, request)
          : pluginFor(adapters, request.namespace).definition.connect(
              ctx,
              request,
            ),
      disconnect: (params: KitDisconnectParams = {}) =>
        disconnectNamespaces(ctx, params),
    } as ZeroDevWalletKit
    // `registered` is rebuilt every render; its entries, memoised by
    // `useAdapter`, are the dependencies. Their number is fixed with the
    // registry, so the list keeps its length between renders.
  }, [eip155, ctx, adapters, ...Object.values(registered)])

  if (namespace === undefined) return kit
  if (namespace === 'eip155') return eip155
  const adapter = registered[namespace]
  if (!adapter) throw unregisteredAdapterError(namespace)
  return adapter
}

async function disconnectNamespaces(
  ctx: AdapterContext,
  { namespace }: KitDisconnectParams,
): Promise<void> {
  const { adapters } = ctx.store.getState()
  if (namespace === 'eip155') {
    return disconnectEvm(ctx, anyAdapterConnected(ctx.store))
  }
  if (namespace)
    return pluginFor(adapters, namespace).definition.disconnect(ctx)
  // Everything goes, so nothing needs protecting from the rest: a
  // wallet-level revoke that takes another namespace down with it is the
  // intended outcome. The registered adapters first, so a dormant-side scan
  // still sees the EVM connection and skips the connector that the EVM
  // disconnect is about to revoke anyway. Each side runs to the end even
  // when another fails; the first failure is reported once all have run.
  // Each call goes through a promise, so an adapter that throws rather
  // than rejects still lets the next one run.
  const results: PromiseSettledResult<void>[] = []
  for (const plugin of adapters) {
    results.push(
      ...(await Promise.allSettled([
        Promise.resolve().then(() => plugin.definition.disconnect(ctx)),
      ])),
    )
  }
  results.push(...(await Promise.allSettled([disconnectEvm(ctx, false)])))
  const failed = results.find(
    (r): r is PromiseRejectedResult => r.status === 'rejected',
  )
  if (failed) throw failed.reason
}
