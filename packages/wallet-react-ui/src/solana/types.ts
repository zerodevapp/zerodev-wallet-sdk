import type { SolanaChain } from '@solana/wallet-standard-chains'
import type { Wallet, WalletAccount } from '@wallet-standard/base'
import type {
  StandardConnectFeature,
  StandardDisconnectFeature,
  StandardEventsFeature,
} from '@wallet-standard/features'

/**
 * A Wallet Standard wallet the kit can connect for Solana: it exposes
 * `standard:connect` and lists at least one `solana:*` chain. Disconnect and
 * events are optional in the standard, so they stay optional here.
 */
export type SolanaStandardWallet = Omit<Wallet, 'features'> & {
  readonly features: StandardConnectFeature &
    Partial<StandardDisconnectFeature & StandardEventsFeature>
  /** Set by the kit's own wallet wrappers (WalletConnect); an installed
   * wallet from the registry has none and counts as `'standard'`. */
  readonly source?: SolanaConnectionSource
}

/** How the kit reached the connected Solana wallet: an installed Wallet
 * Standard wallet, or a WalletConnect session wrapped to look like one. */
export type SolanaConnectionSource = 'standard' | 'walletconnect'

/** `reconnecting` is a silent restore after a reload (no wallet prompt);
 * `connecting` is a connect the user asked for. Same split as wagmi's. */
export type SolanaConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'reconnecting'
  | 'connected'

/**
 * The connected Solana wallet, as the host app consumes it
 * (`kit.solana.connection`). The kit signs nothing: `kit.solana`'s signing
 * members relay to the wallet's own `solana:*` features, and `wallet` +
 * `account` are here for anything else (a `@solana/kit` signer, a library
 * that takes a Wallet Standard wallet).
 */
export type SolanaConnection = {
  source: SolanaConnectionSource
  wallet: SolanaStandardWallet
  account: WalletAccount
  /** Base58 address, exactly as the wallet reports it. Never lowercased. */
  address: string
  publicKey: Uint8Array
  /** The `solana:*` chains this account can be used on. */
  chains: readonly SolanaChain[]
}
