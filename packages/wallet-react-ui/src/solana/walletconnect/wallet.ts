import type { SolanaChain } from '@solana/wallet-standard-chains'
import type {
  SolanaSignAndSendTransactionFeature,
  SolanaSignMessageFeature,
  SolanaSignTransactionFeature,
} from '@solana/wallet-standard-features'
import type {
  IdentifierString,
  WalletAccount,
  WalletIcon,
} from '@wallet-standard/base'
import type {
  StandardConnectFeature,
  StandardDisconnectFeature,
  StandardEventsFeature,
  StandardEventsListeners,
} from '@wallet-standard/features'
import { walletConnectLogo } from '../../auth/brandAssets'
import type { SolanaStandardWallet } from '../types'
import {
  caip2ToSolanaChain,
  parseSessionAccount,
  SOLANA_WALLETCONNECT_CHAINS,
  SOLANA_WALLETCONNECT_EVENTS,
  SOLANA_WALLETCONNECT_METHODS,
} from './chains'
import { base58, base64, withSignature } from './transaction'

/** The slice of a WalletConnect session this module reads. */
export type SolanaWcSession = {
  namespaces: Record<string, { accounts: string[]; methods?: string[] }>
  peer: { metadata: { name?: string; icons?: string[] } }
}

/** The slice of `@walletconnect/universal-provider` this module drives.
 * Structural so tests can stand in a fake. */
export type SolanaWcProvider = {
  session?: SolanaWcSession | undefined
  connect: (opts: {
    optionalNamespaces: Record<
      string,
      { chains: string[]; methods: string[]; events: string[] }
    >
  }) => Promise<unknown>
  disconnect: () => Promise<void>
  request: (
    args: { method: string; params: Record<string, unknown> },
    chain?: string,
  ) => Promise<unknown>
  on: (event: string, listener: (...args: unknown[]) => void) => unknown
  off: (event: string, listener: (...args: unknown[]) => void) => unknown
  /** Expires every pairing that has not settled into a session (with
   * `deletePairings`), which kills an abandoned proposal's QR. The provider
   * calls it itself on disconnect. `abortPairingAttempt` is a no-op since
   * 2.x and is not used. */
  cleanupPendingPairings?: (opts?: {
    deletePairings?: boolean
  }) => Promise<void>
}

/** Wallet Standard feature per `solana_*` method. The settled namespace
 * names the methods the wallet approved; the account advertises only those,
 * so the kit adapter rejects the rest up front instead of sending a request
 * the SDK would refuse. Either transaction-signing method serves
 * `solana:signTransaction`: the batch one signs a list of one as well. */
const FEATURE_BY_METHOD: Record<string, IdentifierString> = {
  solana_signMessage: 'solana:signMessage',
  solana_signTransaction: 'solana:signTransaction',
  solana_signAllTransactions: 'solana:signTransaction',
  solana_signAndSendTransaction: 'solana:signAndSendTransaction',
}

type SessionAccount = WalletAccount & {
  /** The CAIP-2 ids the wallet approved this account on. Requests must name
   * the id the wallet knows, deprecated or not. */
  readonly caip2s: readonly string[]
}

/** The `solana_*` methods the wallet approved. The spec requires a method
 * list; a wallet that omits it is taken to have approved what was proposed. */
function approvedMethods(
  session: SolanaWcSession | undefined,
): readonly string[] {
  return session?.namespaces.solana?.methods ?? SOLANA_WALLETCONNECT_METHODS
}

function accountsOf(session: SolanaWcSession | undefined): SessionAccount[] {
  const byAddress = new Map<string, string[]>()
  for (const entry of session?.namespaces.solana?.accounts ?? []) {
    const parsed = parseSessionAccount(entry)
    if (!parsed || !caip2ToSolanaChain(parsed.caip2)) continue
    byAddress.set(parsed.address, [
      ...(byAddress.get(parsed.address) ?? []),
      parsed.caip2,
    ])
  }
  const methods = approvedMethods(session)
  const features = [
    ...new Set(
      Object.entries(FEATURE_BY_METHOD)
        .filter(([method]) => methods.includes(method))
        .map(([, feature]) => feature),
    ),
  ]
  return [...byAddress.entries()].map(([address, caip2s]) => ({
    address,
    publicKey: base58.decode(address),
    chains: [
      ...new Set(caip2s.map((c) => caip2ToSolanaChain(c) as SolanaChain)),
    ],
    features,
    caip2s,
  }))
}

const wallets = new WeakMap<SolanaWcProvider, SolanaStandardWallet>()
const providersByWallet = new WeakMap<object, SolanaWcProvider>()
/** What the next session proposal lists, per provider. Held outside the
 * wallet so a later call can change it: the provider is cached per project
 * id and the wallet per provider, but the host's declared networks are kit
 * config, which a host that rebuilds its wagmi config can change without a
 * reload. The proposal is read at connect time, so the latest declaration
 * wins. */
const proposals = new WeakMap<SolanaWcProvider, { chains: readonly string[] }>()

export type SolanaWalletConnectWalletOptions = {
  /** The CAIP-2 ids a session proposal lists: the host's declared networks
   * (`walletConnectChainsOf`). Defaults to mainnet and devnet on the first
   * call for a provider; given on a later call, replaces what the cached
   * wallet proposes next. */
  chains?: readonly string[] | undefined
}

/** The Wallet Standard chains behind a list of CAIP-2 ids, in order. */
function standardChainsOf(caip2s: readonly string[]): SolanaChain[] {
  return [
    ...new Set(
      caip2s
        .map(caip2ToSolanaChain)
        .filter((c): c is SolanaChain => c !== undefined),
    ),
  ]
}

/** The provider behind a WalletConnect wallet, for the pairing UI. */
export function providerOfSolanaWalletConnectWallet(
  wallet: object,
): SolanaWcProvider | undefined {
  return providersByWallet.get(wallet)
}

/**
 * A Wallet Standard wallet backed by a WalletConnect `solana` session, one
 * per provider. The rest of the kit (store slice, hooks, kit adapter)
 * then treats a phone wallet exactly like an installed one:
 * `standard:connect` returns the session's accounts, or opens a pairing
 * (the provider emits `display_uri` for the QR) when there is none;
 * `solana:*` signing features relay to the wallet as `solana_*` JSON-RPC.
 * The wallet is cached per provider; `options.chains` on a later call
 * updates what it proposes next.
 */
export function getSolanaWalletConnectWallet(
  provider: SolanaWcProvider,
  options: SolanaWalletConnectWalletOptions = {},
): SolanaStandardWallet {
  const existing = wallets.get(provider)
  if (existing) {
    if (options.chains) proposals.set(provider, { chains: [...options.chains] })
    return existing
  }
  const proposal = {
    chains: [...(options.chains ?? SOLANA_WALLETCONNECT_CHAINS)],
  }
  proposals.set(provider, proposal)
  const proposalChains = () =>
    proposals.get(provider)?.chains ?? proposal.chains

  /** One `solana_*` request for `account`, on the approved id of `chain`
   * (the account's first chain when none is given). */
  const relay = <T>(
    account: WalletAccount,
    chain: IdentifierString | undefined,
    method: string,
    params: Record<string, unknown>,
  ): Promise<T> => {
    const session = accountsOf(provider.session).find(
      (a) => a.address === account.address,
    )
    if (!session) throw new Error('This account is not in the session')
    const target = chain ?? session.chains[0]
    const caip2 = session.caip2s.find((c) => caip2ToSolanaChain(c) === target)
    if (!caip2) throw new Error(`The session does not include ${target}`)
    return provider.request({ method, params }, caip2) as Promise<T>
  }

  /**
   * `fn` over `inputs` one at a time, in order, stopping at the first
   * rejection. Every request is a prompt on the wallet, and a wallet queues
   * them: fired together, a rejection of one would settle the whole call
   * while the others stay open for the user to approve into nowhere, or
   * worse for a send, into the chain.
   */
  const sequentially = async <I, O>(
    inputs: readonly I[],
    fn: (input: I) => Promise<O>,
  ): Promise<O[]> => {
    const outputs: O[] = []
    for (const input of inputs) outputs.push(await fn(input))
    return outputs
  }

  /** One `solana_signAllTransactions` request for `transactions`, all for
   * `account` on `chain`, answered in the same order. */
  const signBatch = async (
    account: WalletAccount,
    chain: IdentifierString | undefined,
    transactions: readonly Uint8Array[],
  ): Promise<Uint8Array[]> => {
    const result = await relay<{ transactions?: unknown }>(
      account,
      chain,
      'solana_signAllTransactions',
      { transactions: transactions.map((t) => base64.encode(t)) },
    )
    const signed = result.transactions
    if (
      !Array.isArray(signed) ||
      signed.length !== transactions.length ||
      !signed.every((t) => typeof t === 'string')
    ) {
      throw new Error(
        `Wallet returned ${Array.isArray(signed) ? signed.length : 'none'} of ${transactions.length} transactions`,
      )
    }
    return signed.map((t: string) => base64.decode(t))
  }

  const listeners = new Set<StandardEventsListeners['change']>()
  const emitAccounts = () => {
    const accounts = accountsOf(provider.session)
    for (const listener of listeners) listener({ accounts })
  }
  const emitGone = () => {
    for (const listener of listeners) listener({ accounts: [] })
  }
  let watching = false
  const watch = () => {
    if (watching) return
    watching = true
    provider.on('session_update', emitAccounts)
    provider.on('accountsChanged', emitAccounts)
    // A wallet that moves to another cluster re-announces its accounts; the
    // session says which chains each is approved on, so the connection's
    // chain list follows. The app's own chain (`kit.solana.chain`) does not.
    provider.on('chainChanged', emitAccounts)
    provider.on('session_delete', emitGone)
    provider.on('disconnect', emitGone)
  }

  const features: StandardConnectFeature &
    StandardDisconnectFeature &
    StandardEventsFeature &
    SolanaSignMessageFeature &
    SolanaSignTransactionFeature &
    SolanaSignAndSendTransactionFeature = {
    'standard:connect': {
      version: '1.0.0',
      connect: async (input) => {
        if (accountsOf(provider.session).length === 0) {
          if (input?.silent) {
            throw new Error('No WalletConnect session to restore')
          }
          await provider.connect({
            optionalNamespaces: {
              solana: {
                chains: [...proposalChains()],
                methods: [...SOLANA_WALLETCONNECT_METHODS],
                events: [...SOLANA_WALLETCONNECT_EVENTS],
              },
            },
          })
        }
        const accounts = accountsOf(provider.session)
        if (accounts.length === 0) {
          // Say what the wallet did approve: a wallet that handles only EVM
          // over WalletConnect (MetaMask, at the time of writing) settles
          // with an eip155 namespace and no solana one.
          const approved = Object.keys(provider.session?.namespaces ?? {})
          throw new Error(
            approved.length > 0
              ? `${provider.session?.peer.metadata.name ?? 'The wallet'} approved ${approved.join(', ')} but no Solana account; it may not support Solana over WalletConnect`
              : 'The wallet approved no Solana account',
          )
        }
        return { accounts }
      },
    },
    'standard:disconnect': {
      version: '1.0.0',
      disconnect: () => provider.disconnect(),
    },
    'standard:events': {
      version: '1.0.0',
      on: (event, listener) => {
        if (event !== 'change') return () => {}
        watch()
        listeners.add(listener)
        return () => {
          listeners.delete(listener)
        }
      },
    },
    'solana:signMessage': {
      version: '1.0.0',
      signMessage: (...inputs) =>
        sequentially(inputs, async ({ account, message }) => {
          const { signature } = await relay<{ signature: string }>(
            account,
            undefined,
            'solana_signMessage',
            { message: base58.encode(message), pubkey: account.address },
          )
          return {
            signedMessage: message,
            signature: base58.decode(signature),
            signatureType: 'ed25519' as const,
          }
        }),
    },
    'solana:signTransaction': {
      version: '1.0.0',
      supportedTransactionVersions: ['legacy', 0],
      signTransaction: async (...inputs) => {
        // Several inputs are one prompt where the wallet approved
        // `solana_signAllTransactions`, which has no Wallet Standard
        // counterpart: the standard's batch is this call with several
        // inputs. That method names no account or chain, so a batch has to
        // share both. Otherwise each input is its own request and prompt:
        // `solana_signTransaction` where approved, else a batch of one, for
        // a wallet that approved only the batch method.
        const approved = approvedMethods(provider.session)
        const canBatch = approved.includes('solana_signAllTransactions')
        const canSingle = approved.includes('solana_signTransaction')
        const [first] = inputs
        const oneBatch =
          canBatch &&
          first !== undefined &&
          (inputs.length > 1 || !canSingle) &&
          inputs.every(
            (i) =>
              i.account.address === first.account.address &&
              i.chain === first.chain,
          )
        if (oneBatch) {
          const signed = await signBatch(
            first.account,
            first.chain,
            inputs.map((i) => i.transaction),
          )
          return signed.map((signedTransaction) => ({ signedTransaction }))
        }
        return sequentially(inputs, async ({ account, transaction, chain }) => {
          if (!canSingle) {
            const [signed] = await signBatch(account, chain, [transaction])
            return { signedTransaction: signed as Uint8Array }
          }
          const result = await relay<{
            signature?: string
            transaction?: string
          }>(account, chain, 'solana_signTransaction', {
            transaction: base64.encode(transaction),
          })
          // Newer wallets return the signed transaction; the spec's
          // baseline is the signature alone, which we splice in.
          if (result.transaction) {
            return { signedTransaction: base64.decode(result.transaction) }
          }
          if (!result.signature) {
            throw new Error(
              'Wallet returned neither a transaction nor a signature',
            )
          }
          return {
            signedTransaction: withSignature(
              transaction,
              base58.decode(account.address),
              base58.decode(result.signature),
            ),
          }
        })
      },
    },
    'solana:signAndSendTransaction': {
      version: '1.0.0',
      supportedTransactionVersions: ['legacy', 0],
      signAndSendTransaction: (...inputs) =>
        sequentially(
          inputs,
          async ({ account, transaction, chain, options }) => {
            const { signature } = await relay<{ signature: string }>(
              account,
              chain,
              'solana_signAndSendTransaction',
              {
                transaction: base64.encode(transaction),
                ...(options && { sendOptions: options }),
              },
            )
            return { signature: base58.decode(signature) }
          },
        ),
    },
  }

  const wallet: SolanaStandardWallet = {
    version: '1.0.0',
    source: 'walletconnect',
    get name() {
      return provider.session?.peer.metadata.name ?? 'WalletConnect'
    },
    get icon() {
      return (provider.session?.peer.metadata.icons?.[0] ??
        walletConnectLogo) as WalletIcon
    },
    get chains() {
      return standardChainsOf(proposalChains())
    },
    get accounts() {
      return accountsOf(provider.session)
    },
    features,
  }
  wallets.set(provider, wallet)
  providersByWallet.set(wallet, provider)
  return wallet
}
