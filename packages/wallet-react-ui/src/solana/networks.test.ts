import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SOLANA_NETWORKS,
  resolveSolanaNetworks,
  solanaDevnet,
  solanaMainnet,
  solanaTestnet,
  walletConnectChainsOf,
} from './networks'
import { SOLANA_CAIP2 } from './walletconnect/chains'

describe('resolveSolanaNetworks', () => {
  it('defaults to mainnet and devnet with mainnet current', () => {
    expect(resolveSolanaNetworks()).toEqual({
      networks: DEFAULT_SOLANA_NETWORKS,
      defaultChain: 'solana:mainnet',
    })
    expect(DEFAULT_SOLANA_NETWORKS.map((n) => n.chain)).toEqual([
      'solana:mainnet',
      'solana:devnet',
    ])
  })

  it('takes the first declared network as the default chain', () => {
    expect(
      resolveSolanaNetworks({ networks: [solanaDevnet, solanaMainnet] })
        .defaultChain,
    ).toBe('solana:devnet')
  })

  it('keeps a declared default and a custom rpcUrl', () => {
    const devnet = { ...solanaDevnet, rpcUrl: 'https://rpc.example/devnet' }
    const resolved = resolveSolanaNetworks({
      networks: [solanaMainnet, devnet],
      defaultChain: 'solana:devnet',
    })
    expect(resolved.defaultChain).toBe('solana:devnet')
    expect(resolved.networks[1]?.rpcUrl).toBe('https://rpc.example/devnet')
  })

  it('refuses an empty list, a duplicate, and an undeclared default', () => {
    expect(() => resolveSolanaNetworks({ networks: [] })).toThrow(
      'must list a network',
    )
    expect(() =>
      resolveSolanaNetworks({ networks: [solanaMainnet, solanaMainnet] }),
    ).toThrow('lists solana:mainnet twice')
    expect(() =>
      resolveSolanaNetworks({
        networks: [solanaMainnet],
        defaultChain: 'solana:testnet',
      }),
    ).toThrow('solana:testnet is not in `solana.networks`')
  })
})

describe('walletConnectChainsOf', () => {
  it('lists every CAIP-2 id of the declared networks, deprecated ones included', () => {
    expect(walletConnectChainsOf([solanaMainnet, solanaTestnet])).toEqual([
      SOLANA_CAIP2.mainnet,
      SOLANA_CAIP2.deprecatedMainnet,
      SOLANA_CAIP2.testnet,
    ])
  })

  it('derives the ids from the chain, so a network cannot propose another cluster', () => {
    // A host-built network is only a chain plus metadata; the ids come from
    // the kit's own table.
    const devnetByAnotherName = { ...solanaDevnet, name: 'Dev' }
    expect(walletConnectChainsOf([devnetByAnotherName])).toEqual([
      SOLANA_CAIP2.devnet,
      SOLANA_CAIP2.deprecatedDevnet,
    ])
    expect(
      walletConnectChainsOf([
        { chain: 'solana:localnet', name: 'Local', testnet: true },
      ]),
    ).toEqual([])
  })
})
