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
// Chain adapters: what `zeroDevWallet({ adapters })` takes, and the contract
// a new namespace is written to (with `KitWalletMap` and
// `KitNamespaceMembersMap` augmented for its types).
export {
  type AdapterConnectionSlice,
  createAdapterPlugin,
  type KitAdapterDefinition,
  type KitAdapterPlugin,
} from './kit/adapter.js'
export { solanaAdapter } from './kit/solana.js'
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
  KitWalletMap,
  SolanaAdapterMembers,
  ZeroDevWalletKit,
  ZeroDevWalletKitOptions,
} from './kit/types.js'
export { useZeroDevWalletKit } from './kit/useZeroDevWalletKit.js'
// Solana reads, over the current network's `rpcUrl`: the endpoint with a
// minimal request, and SOL / token balances through TanStack Query.
export {
  type SolanaBalance,
  type UseSolanaBalanceOptions,
  useSolanaBalance,
} from './solana/hooks/useSolanaBalance.js'
export { type SolanaRpc, useSolanaRpc } from './solana/hooks/useSolanaRpc.js'
export { useSolanaTokenBalances } from './solana/hooks/useSolanaTokenBalances.js'
// Solana networks: declared on `zeroDevWallet({ solana })`, read on
// `useZeroDevWalletKit().solana` (`chain`, `networks`, `switchChain`).
export {
  type SolanaNetwork,
  type SolanaNetworksConfig,
  solanaDevnet,
  solanaMainnet,
  solanaTestnet,
} from './solana/networks.js'
export {
  formatSol,
  SolanaRpcError,
  type SolanaTokenBalance,
} from './solana/rpc.js'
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
export type { KitAdapterSlices } from './store.js'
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
