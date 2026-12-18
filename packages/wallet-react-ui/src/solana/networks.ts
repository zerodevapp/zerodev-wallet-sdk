import {
  SOLANA_DEVNET_CHAIN,
  SOLANA_MAINNET_CHAIN,
  SOLANA_TESTNET_CHAIN,
  type SolanaChain,
} from '@solana/wallet-standard-chains'
import { SOLANA_CAIP2 } from './walletconnect/chains'

/**
 * A Solana cluster the app runs on. The kit's network model is the Wallet
 * Standard's: a cluster is one of its chain ids, which is what a wallet
 * account lists and what a signing call names. WalletConnect speaks CAIP-2
 * instead, so a network also carries the ids a session proposal lists for
 * it, deprecated spellings included so older wallets can approve.
 */
export type SolanaNetwork = {
  /** The Wallet Standard chain id, `solana:mainnet` and so on. */
  chain: SolanaChain
  /** Display name. */
  name: string
  /** CAIP-2 ids WalletConnect knows this cluster by, current first. */
  caip2s: readonly string[]
  /** An RPC endpoint for this cluster, for the host's own client and for
   * the kit's RPC hooks when they land. Unused by signing. */
  rpcUrl?: string | undefined
  testnet: boolean
}

export const solanaMainnet: SolanaNetwork = {
  chain: SOLANA_MAINNET_CHAIN,
  name: 'Solana',
  caip2s: [SOLANA_CAIP2.mainnet, SOLANA_CAIP2.deprecatedMainnet],
  testnet: false,
}

export const solanaDevnet: SolanaNetwork = {
  chain: SOLANA_DEVNET_CHAIN,
  name: 'Solana Devnet',
  caip2s: [SOLANA_CAIP2.devnet, SOLANA_CAIP2.deprecatedDevnet],
  testnet: true,
}

export const solanaTestnet: SolanaNetwork = {
  chain: SOLANA_TESTNET_CHAIN,
  name: 'Solana Testnet',
  caip2s: [SOLANA_CAIP2.testnet],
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

/** The CAIP-2 ids a WalletConnect session proposal lists for `networks`. */
export function walletConnectChainsOf(
  networks: readonly SolanaNetwork[],
): string[] {
  return networks.flatMap((n) => [...n.caip2s])
}
