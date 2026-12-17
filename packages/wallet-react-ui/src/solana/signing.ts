import type { SolanaChain } from '@solana/wallet-standard-chains'
import type {
  SolanaSignAndSendTransactionFeature,
  SolanaSignAndSendTransactionOptions,
  SolanaSignMessageFeature,
  SolanaSignTransactionFeature,
} from '@solana/wallet-standard-features'
import type { SolanaConnection } from './types'

/**
 * The signing members of the kit's Solana adapter, relayed to the connected
 * wallet's own Wallet Standard features: the kit signs nothing, the wallet
 * (Phantom, MetaMask, a phone over WalletConnect) shows its prompt and
 * answers. Bytes in, bytes out: a host serialises with the library it
 * already uses (`@solana/kit`, web3.js) and the kit takes no side.
 *
 * A member is `null` while nothing is connected, and `null` when the wallet
 * or the connected account does not declare its feature: capabilities are
 * per wallet and per account (a hardware or watch-only account can sign
 * less than its wallet), so a method is offered only when both agree.
 */
export type SolanaSigning = {
  /** Sign raw message bytes with the connected account. */
  signMessage:
    | ((message: Uint8Array) => Promise<{
        signature: Uint8Array
        /** The bytes the wallet actually signed (some wallets prefix). */
        signedMessage: Uint8Array
      }>)
    | null
  /** Sign a serialized transaction (legacy or v0) and return the signed
   * bytes. `chain` defaults to the account's first chain. */
  signTransaction:
    | ((transaction: Uint8Array, chain?: SolanaChain) => Promise<Uint8Array>)
    | null
  /** Sign several serialized transactions in one prompt, where the wallet
   * can, and return the signed bytes in the same order. All on one `chain`,
   * defaulting to the account's first. An empty list signs nothing. */
  signAllTransactions:
    | ((
        transactions: readonly Uint8Array[],
        chain?: SolanaChain,
      ) => Promise<Uint8Array[]>)
    | null
  /** Sign and broadcast through the wallet; resolves to the transaction
   * signature bytes. */
  signAndSendTransaction:
    | ((
        transaction: Uint8Array,
        chain?: SolanaChain,
        options?: SolanaSignAndSendTransactionOptions,
      ) => Promise<Uint8Array>)
    | null
}

const DISCONNECTED: SolanaSigning = {
  signMessage: null,
  signTransaction: null,
  signAllTransactions: null,
  signAndSendTransaction: null,
}

/**
 * The signing members for `connection`, or every member `null` for none.
 * Pure: the result is bound to the connection's account and chains, so it
 * is rebuilt when the connection changes (an account switch in the wallet
 * makes a new connection) and can be memoised on it.
 */
export function buildSolanaSigning(
  connection: SolanaConnection | null,
): SolanaSigning {
  if (!connection) return DISCONNECTED
  const { wallet, account } = connection
  const features = wallet.features as Partial<
    SolanaSignMessageFeature &
      SolanaSignTransactionFeature &
      SolanaSignAndSendTransactionFeature
  >
  const defaultChain = connection.chains[0]

  const forAccount = <K extends keyof typeof features>(name: K) =>
    account.features.includes(name) ? features[name] : undefined
  const signMessageFeature = forAccount('solana:signMessage')
  const signTransactionFeature = forAccount('solana:signTransaction')
  const signAndSendFeature = forAccount('solana:signAndSendTransaction')

  return {
    signMessage: signMessageFeature
      ? async (message) => {
          const [result] = await signMessageFeature.signMessage({
            account,
            message,
          })
          if (!result) throw new Error('Wallet returned no signature')
          return {
            signature: new Uint8Array(result.signature),
            signedMessage: new Uint8Array(result.signedMessage),
          }
        }
      : null,
    signTransaction: signTransactionFeature
      ? async (transaction, chain = defaultChain) => {
          const [result] = await signTransactionFeature.signTransaction({
            account,
            transaction,
            ...(chain && { chain }),
          })
          if (!result) throw new Error('Wallet returned no transaction')
          return new Uint8Array(result.signedTransaction)
        }
      : null,
    // The Wallet Standard has no separate "sign all": its `signTransaction`
    // takes several inputs, and a wallet answers them in one prompt (the
    // WalletConnect wrapper relays a batch as `solana_signAllTransactions`).
    signAllTransactions: signTransactionFeature
      ? async (transactions, chain = defaultChain) => {
          if (transactions.length === 0) return []
          const results = await signTransactionFeature.signTransaction(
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
      : null,
    signAndSendTransaction: signAndSendFeature
      ? async (transaction, chain = defaultChain, options) => {
          if (!chain) {
            throw new Error('A Solana chain is required to send a transaction')
          }
          const [result] = await signAndSendFeature.signAndSendTransaction({
            account,
            transaction,
            chain,
            ...(options && { options }),
          })
          if (!result) throw new Error('Wallet returned no signature')
          return new Uint8Array(result.signature)
        }
      : null,
  }
}
