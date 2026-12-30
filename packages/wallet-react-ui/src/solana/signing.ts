import type { SolanaChain } from '@solana/wallet-standard-chains'
import type {
  SolanaSignAndSendTransactionFeature,
  SolanaSignAndSendTransactionOptions,
  SolanaSignMessageFeature,
  SolanaSignTransactionFeature,
} from '@solana/wallet-standard-features'
import type { SolanaConnection } from './types'

/** The Wallet Standard signing features the kit relays. */
export type SolanaSigningFeature =
  | 'solana:signMessage'
  | 'solana:signTransaction'
  | 'solana:signAndSendTransaction'

const SIGNING_FEATURES: readonly SolanaSigningFeature[] = [
  'solana:signMessage',
  'solana:signTransaction',
  'solana:signAndSendTransaction',
]

/**
 * Thrown (as a rejection) by a signing member the connected wallet cannot
 * serve. `reason` says why: nothing is connected, the wallet does not
 * declare the feature, or the wallet does but the connected account (a
 * hardware or watch-only account, say) does not. Gate UI on `features`
 * instead of catching this.
 */
export class SolanaFeatureUnsupportedError extends Error {
  override readonly name = 'SolanaFeatureUnsupportedError'
  readonly feature: SolanaSigningFeature
  readonly reason: 'disconnected' | 'wallet' | 'account'

  constructor(
    feature: SolanaSigningFeature,
    reason: 'disconnected' | 'wallet' | 'account',
    walletName?: string,
  ) {
    super(
      reason === 'disconnected'
        ? `No Solana wallet is connected to ${feature.slice('solana:'.length)}`
        : reason === 'wallet'
          ? `${walletName ?? 'The wallet'} does not support ${feature}`
          : `The connected ${walletName ?? 'wallet'} account does not support ${feature}`,
    )
    this.feature = feature
    this.reason = reason
  }
}

/**
 * The signing members of the kit's Solana adapter, relayed to the connected
 * wallet's own Wallet Standard features: the kit signs nothing, the wallet
 * (Phantom, MetaMask, a phone over WalletConnect) shows its prompt and
 * answers. Bytes in, bytes out: a host serialises with the library it
 * already uses (`@solana/kit`, web3.js) and the kit takes no side.
 *
 * Every member is always a function. One the connected wallet cannot serve
 * rejects with `SolanaFeatureUnsupportedError`, so a missing capability is
 * an error the host sees, never a silent no-op; `features` lists what the
 * wallet and the connected account both declare, for gating UI up front.
 * Capabilities are per wallet and per account (a hardware or watch-only
 * account can sign less than its wallet), so a feature is listed only when
 * both agree.
 */
export type SolanaSigning = {
  /** The signing features the connected wallet and account both declare;
   * empty while disconnected. `signAllTransactions` needs
   * `solana:signTransaction`. */
  features: readonly SolanaSigningFeature[]
  /** Sign raw message bytes with the connected account. */
  signMessage: (message: Uint8Array) => Promise<{
    signature: Uint8Array
    /** The bytes the wallet actually signed (some wallets prefix). */
    signedMessage: Uint8Array
  }>
  /** Sign a serialized transaction (legacy or v0) and return the signed
   * bytes. `chain` defaults to the account's first chain. */
  signTransaction: (
    transaction: Uint8Array,
    chain?: SolanaChain,
  ) => Promise<Uint8Array>
  /** Sign several serialized transactions in one prompt, where the wallet
   * can, and return the signed bytes in the same order. All on one `chain`,
   * defaulting to the account's first. An empty list signs nothing. */
  signAllTransactions: (
    transactions: readonly Uint8Array[],
    chain?: SolanaChain,
  ) => Promise<Uint8Array[]>
  /** Sign and broadcast through the wallet; resolves to the transaction
   * signature bytes. */
  signAndSendTransaction: (
    transaction: Uint8Array,
    chain?: SolanaChain,
    options?: SolanaSignAndSendTransactionOptions,
  ) => Promise<Uint8Array>
}

const unsupported =
  (feature: SolanaSigningFeature) =>
  (reason: 'disconnected' | 'wallet' | 'account', walletName?: string) =>
  async () => {
    throw new SolanaFeatureUnsupportedError(feature, reason, walletName)
  }

const DISCONNECTED: SolanaSigning = {
  features: [],
  signMessage: unsupported('solana:signMessage')('disconnected'),
  signTransaction: unsupported('solana:signTransaction')('disconnected'),
  signAllTransactions: unsupported('solana:signTransaction')('disconnected'),
  signAndSendTransaction: unsupported('solana:signAndSendTransaction')(
    'disconnected',
  ),
}

/**
 * The signing members for `connection`, or the disconnected set (empty
 * `features`, every method rejecting) for none. `chain` is the app's
 * current cluster (`kit.solana.chain`), the default for every call; without
 * one, the account's first chain. A call on a chain the connected account
 * does not list rejects before reaching the wallet, instead of the wallet
 * signing on a cluster the app did not mean. Pure: the result is bound to
 * the connection and the chain, so it is rebuilt when either changes (an
 * account switch in the wallet makes a new connection) and can be memoised
 * on them.
 */
export function buildSolanaSigning(
  connection: SolanaConnection | null,
  chain?: SolanaChain,
): SolanaSigning {
  if (!connection) return DISCONNECTED
  const { wallet, account } = connection
  const walletFeatures = wallet.features as Partial<
    SolanaSignMessageFeature &
      SolanaSignTransactionFeature &
      SolanaSignAndSendTransactionFeature
  >
  const defaultChain = chain ?? connection.chains[0]
  const onChain = (target: SolanaChain | undefined) => {
    if (target && !connection.chains.includes(target)) {
      throw new Error(
        `The connected ${wallet.name} account is not available on ${target} (it lists ${connection.chains.join(', ') || 'no Solana chain'})`,
      )
    }
    return target
  }

  /** The feature, or the rejecting stand-in that says which side lacks it. */
  const feature = <K extends SolanaSigningFeature>(name: K) => {
    const declared = walletFeatures[name]
    if (!declared) return { reject: unsupported(name)('wallet', wallet.name) }
    if (!account.features.includes(name)) {
      return { reject: unsupported(name)('account', wallet.name) }
    }
    return { declared }
  }
  const signMessageFeature = feature('solana:signMessage')
  const signTransactionFeature = feature('solana:signTransaction')
  const signAndSendFeature = feature('solana:signAndSendTransaction')

  return {
    features: SIGNING_FEATURES.filter((name) => 'declared' in feature(name)),
    signMessage: signMessageFeature.declared
      ? async (message) => {
          const [result] = await signMessageFeature.declared.signMessage({
            account,
            message,
          })
          if (!result) throw new Error('Wallet returned no signature')
          return {
            signature: new Uint8Array(result.signature),
            signedMessage: new Uint8Array(result.signedMessage),
          }
        }
      : signMessageFeature.reject,
    signTransaction: signTransactionFeature.declared
      ? async (transaction, target = defaultChain) => {
          const chain = onChain(target)
          const [result] =
            await signTransactionFeature.declared.signTransaction({
              account,
              transaction,
              ...(chain && { chain }),
            })
          if (!result) throw new Error('Wallet returned no transaction')
          return new Uint8Array(result.signedTransaction)
        }
      : signTransactionFeature.reject,
    // The Wallet Standard has no separate "sign all": its `signTransaction`
    // takes several inputs, and a wallet answers them in one prompt (the
    // WalletConnect wrapper relays a batch as `solana_signAllTransactions`).
    signAllTransactions: signTransactionFeature.declared
      ? async (transactions, target = defaultChain) => {
          if (transactions.length === 0) return []
          const chain = onChain(target)
          const results = await signTransactionFeature.declared.signTransaction(
            ...transactions.map((transaction) => ({
              account,
              transaction,
              ...(chain && { chain }),
            })),
          )
          if (results.length !== transactions.length) {
            throw new Error(
              `Wallet returned ${results.length} of ${transactions.length} transactions`,
            )
          }
          return results.map((r) => new Uint8Array(r.signedTransaction))
        }
      : signTransactionFeature.reject,
    signAndSendTransaction: signAndSendFeature.declared
      ? async (transaction, target = defaultChain, options) => {
          const chain = onChain(target)
          if (!chain) {
            throw new Error('A Solana chain is required to send a transaction')
          }
          const [result] =
            await signAndSendFeature.declared.signAndSendTransaction({
              account,
              transaction,
              chain,
              ...(options && { options }),
            })
          if (!result) throw new Error('Wallet returned no signature')
          return new Uint8Array(result.signature)
        }
      : signAndSendFeature.reject,
  }
}
