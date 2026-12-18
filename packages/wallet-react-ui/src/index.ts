/**
 * @zerodev/wallet-react-ui
 * React UI components and enhanced connector for ZeroDev Wallet SDK
 */

// Auth
export { ConnectWallet } from './auth'
export { useAuth } from './auth/hooks/useAuth'
// Connected wallet identity (call-compatible with AppKit's useWalletInfo)
export type {
  WalletInfo,
  WalletSource,
} from './auth/hooks/useWalletInfo.js'
export { useWalletInfo } from './auth/hooks/useWalletInfo.js'
export { SignUp } from './auth/pages/SignUp'
export type { AuthMethod, AuthStep, EmailAuthMethod } from './auth/types'
export {
  AuthFlowDismissedError,
  isCancellationError,
} from './auth/utils/isCancellationError.js'
export type { WalletId } from './auth/walletGuide'
// Connector
export type {
  // SigningConfig,
  ZeroDevKitConnectorParams,
} from './connector.js'
export { zeroDevWallet } from './connector.js'
// History
export { TxHistory, type TxHistoryProps } from './history/pages'
export { History, type HistoryProps } from './history/pages/History'
export {
  TransactionDetails,
  type TransactionDetailsProps,
} from './history/pages/TransactionDetails'
export {
  TxHistoryView,
  type TxHistoryViewProps,
} from './history/pages/TxHistoryView'
export type { HistoryFeed, TxHistoryEntry } from './history/types'
export { toTxHistoryEntry } from './history/utils/toTxHistoryEntry'
// Kit: both namespaces behind one hook
export type {
  KitAccount,
  KitAccountStatus,
  KitAdapter,
  KitAdapterCore,
  KitConnectParams,
  KitConnectRequest,
  KitDisconnectParams,
  KitNamespace,
  KitNamespaceMembers,
  KitNamespaceMembersMap,
  KitWallet,
  SolanaAdapterMembers,
  ZeroDevWalletKit,
  ZeroDevWalletKitOptions,
} from './kit/types.js'
export { useZeroDevWalletKit } from './kit/useZeroDevWalletKit.js'
// Solana networks: declared on `zeroDevWallet({ solana })`, read on
// `useZeroDevWalletKit().solana` (`chain`, `networks`, `switchChain`).
export {
  type SolanaNetwork,
  type SolanaNetworksConfig,
  solanaDevnet,
  solanaMainnet,
  solanaTestnet,
} from './solana/networks.js'
// Solana signing lives on `useZeroDevWalletKit().solana` (the kit signs
// nothing: the methods relay to the wallet's own features). A member the
// wallet cannot serve rejects with `SolanaFeatureUnsupportedError`.
export {
  SolanaFeatureUnsupportedError,
  type SolanaSigning,
  type SolanaSigningFeature,
} from './solana/signing.js'
export type {
  SolanaConnection,
  SolanaConnectionSource,
  SolanaConnectionStatus,
  SolanaStandardWallet,
} from './solana/types.js'
export {
  type ZeroDevWalletConnectParams,
  zeroDevWalletConnect,
} from './zeroDevWalletConnect.js'

// Signing
// export type { SignatureRequestProps } from './signing'
// export { SignatureRequest } from './signing'
// export { usePendingRequest } from './signing/hooks/usePendingRequest.js'
// export { usePendingRequests } from './signing/hooks/usePendingRequests.js'
//
// export type { PendingRequest, Request, RequestMethod } from './types.js'
