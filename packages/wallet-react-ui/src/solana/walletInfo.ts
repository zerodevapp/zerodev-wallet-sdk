import type { WalletInfo } from '../auth/hooks/useWalletInfo'
import type { SolanaConnection } from './types'

/** Identity of the wallet behind a Solana connection: its own name and
 * icon, reached through the Wallet Standard registry or a WalletConnect
 * session. */
export function solanaWalletInfo(connection: SolanaConnection): WalletInfo {
  return {
    name: connection.wallet.name,
    icon: connection.wallet.icon,
    source:
      connection.source === 'walletconnect'
        ? 'walletconnect'
        : 'wallet-standard',
  }
}
