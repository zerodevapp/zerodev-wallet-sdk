/**
 * @zerodev/wallet-react-ui
 * React UI components and enhanced connector for ZeroDev Wallet SDK
 */

// History
// Re-exported so the hook an app calls is the copy TxHistory calls: both
// then share one cache entry.
export {
  type DataApiChainId,
  type DataApiEnvironment,
  dataApiChainId,
  eip155ChainId,
  useTransactionHistory,
} from '@zerodev/wallet-data'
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
export {
  TxHistory,
  type TxHistoryDataApi,
  type TxHistoryProps,
} from './history/pages'
export { History, type HistoryProps } from './history/pages/History'
export {
  TransactionDetails,
  type TransactionDetailsProps,
} from './history/pages/TransactionDetails'
export {
  TxHistoryView,
  type TxHistoryViewProps,
} from './history/pages/TxHistoryView'
export type {
  HistoryFeed,
  TxHistoryEntry,
  TxHistoryStatus,
} from './history/types'
export {
  type AssetFallback,
  type StackedAsset,
  toTxHistoryEntry,
} from './history/utils/toTxHistoryEntry'
// Kit: both namespaces behind one hook
export type {
  KitAccount,
  KitAccountStatus,
  KitAdapter,
  KitConnectParams,
  KitConnectRequest,
  KitDisconnectParams,
  KitNamespace,
  KitWallet,
  ZeroDevWalletKit,
  ZeroDevWalletKitOptions,
} from './kit/types.js'
export { useZeroDevWalletKit } from './kit/useZeroDevWalletKit.js'
// Solana signing (the kit signs nothing: the handle relays to the wallet's
// own features). Connection state, wallets and connect/disconnect are on
// `useZeroDevWalletKit`.
export {
  type SolanaWalletHandle,
  useSolanaWallet,
} from './solana/hooks/useSolanaWallet.js'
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

// review-demo: touch
