import {
  SOLANA_DEVNET_CHAIN,
  SOLANA_MAINNET_CHAIN,
  SOLANA_TESTNET_CHAIN,
  type SolanaChain,
} from '@solana/wallet-standard-chains'
import { solanaChainToCaip2s } from './walletconnect/chains'

/**
 * A Solana cluster the app runs on. The kit's network model is the Wallet
 * Standard's: a cluster is one of its chain ids, which is what a wallet
 * account lists and what a signing call names. WalletConnect speaks CAIP-2
 * instead; the ids a session proposal lists for a chain come from the kit's
 * own table (`solanaChainToCaip2s`), not from the network, so a declaration
 * cannot propose one cluster under another's name.
 */
export type SolanaNetwork = {
  /** The Wallet Standard chain id, `solana:mainnet` and so on. */
  chain: SolanaChain
  /** Display name. */
  name: string
  /** The RPC endpoint the kit's balance hooks and `useSolanaRpc` use for
   * this cluster, and the one to hand your own client. The presets carry a
   * public endpoint that answers browsers: PublicNode for mainnet, since
   * the Foundation's `api.mainnet-beta.solana.com` refuses app traffic
   * (HTTP 403), and the Foundation's devnet and testnet endpoints. All of
   * them rate-limit: fine for development, set your own for production
   * (`{ ...solanaMainnet, rpcUrl }`). Unused by signing. */
  rpcUrl?: string | undefined
  testnet: boolean
}

export const solanaMainnet: SolanaNetwork = {
  chain: SOLANA_MAINNET_CHAIN,
  name: 'Solana',
  // Not `api.mainnet-beta.solana.com`: it answers 403 to app requests.
  // PublicNode is what viem's chain defaults use for EVM, too.
  rpcUrl: 'https://solana-rpc.publicnode.com',
  testnet: false,
}

export const solanaDevnet: SolanaNetwork = {
  chain: SOLANA_DEVNET_CHAIN,
  name: 'Solana Devnet',
  rpcUrl: 'https://api.devnet.solana.com',
  testnet: true,
}

export const solanaTestnet: SolanaNetwork = {
  chain: SOLANA_TESTNET_CHAIN,
  name: 'Solana Testnet',
  rpcUrl: 'https://api.testnet.solana.com',
  testnet: true,
}

/**
 * What a host declares on `zeroDevWallet({ solana })`. Omitted, the kit
 * offers mainnet and devnet with mainnet current, which is what it did
 * before networks could be declared.
 */
export type SolanaNetworksConfig = {
  /** The clusters the app runs on; the WalletConnect proposal lists these.
   * Spread a preset to change its `rpcUrl`. */
  networks?: readonly SolanaNetwork[] | undefined
  /** The cluster signing calls target until `switchChain`; defaults to the
   * first network. */
  defaultChain?: SolanaChain | undefined
}

export type ResolvedSolanaNetworks = {
  networks: readonly SolanaNetwork[]
  defaultChain: SolanaChain
}

export const DEFAULT_SOLANA_NETWORKS: readonly SolanaNetwork[] = [
  solanaMainnet,
  solanaDevnet,
]

/** Validate and fill in a host's network config. Throws on a config that
 * cannot work: no networks, a chain declared twice, or a default that is
 * not declared. */
export function resolveSolanaNetworks(
  config: SolanaNetworksConfig = {},
): ResolvedSolanaNetworks {
  const networks = config.networks ?? DEFAULT_SOLANA_NETWORKS
  const [first] = networks
  if (!first) {
    throw new Error('zeroDevWallet: `solana.networks` must list a network')
  }
  const seen = new Set<SolanaChain>()
  for (const { chain } of networks) {
    if (seen.has(chain)) {
      throw new Error(`zeroDevWallet: \`solana.networks\` lists ${chain} twice`)
    }
    seen.add(chain)
  }
  const defaultChain = config.defaultChain ?? first.chain
  if (!seen.has(defaultChain)) {
    throw new Error(
      `zeroDevWallet: \`solana.defaultChain\` ${defaultChain} is not in \`solana.networks\``,
    )
  }
  // A copy: the host's array must not reach into the store, where a later
  // push would bypass the checks above.
  return { networks: [...networks], defaultChain }
}

/** The CAIP-2 ids a WalletConnect session proposal lists for `networks`:
 * each chain's current id and its deprecated spelling, so older wallets can
 * approve too. */
export function walletConnectChainsOf(
  networks: readonly SolanaNetwork[],
): string[] {
  return networks.flatMap((n) => [...solanaChainToCaip2s(n.chain)])
}
