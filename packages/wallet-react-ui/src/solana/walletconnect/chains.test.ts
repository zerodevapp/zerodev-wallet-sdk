import { describe, expect, it } from 'vitest'
import {
  caip2ToSolanaChain,
  parseSessionAccount,
  SOLANA_CAIP2,
  solanaChainToCaip2s,
} from './chains'

describe('solana chain ids', () => {
  it('maps CAIP-2 ids, deprecated ones included, to Wallet Standard names', () => {
    expect(caip2ToSolanaChain(SOLANA_CAIP2.mainnet)).toBe('solana:mainnet')
    expect(caip2ToSolanaChain(SOLANA_CAIP2.deprecatedMainnet)).toBe(
      'solana:mainnet',
    )
    expect(caip2ToSolanaChain(SOLANA_CAIP2.devnet)).toBe('solana:devnet')
    expect(caip2ToSolanaChain(SOLANA_CAIP2.deprecatedDevnet)).toBe(
      'solana:devnet',
    )
    expect(caip2ToSolanaChain(SOLANA_CAIP2.testnet)).toBe('solana:testnet')
    expect(caip2ToSolanaChain('solana:nope')).toBeUndefined()
  })

  it('maps a chain back to its ids, current first, and to none for localnet', () => {
    expect(solanaChainToCaip2s('solana:mainnet')).toEqual([
      SOLANA_CAIP2.mainnet,
      SOLANA_CAIP2.deprecatedMainnet,
    ])
    expect(solanaChainToCaip2s('solana:testnet')).toEqual([
      SOLANA_CAIP2.testnet,
    ])
    expect(solanaChainToCaip2s('solana:localnet')).toEqual([])
    // Round trip: every id a chain proposes parses back to that chain.
    for (const chain of [
      'solana:mainnet',
      'solana:devnet',
      'solana:testnet',
    ] as const) {
      for (const id of solanaChainToCaip2s(chain)) {
        expect(caip2ToSolanaChain(id)).toBe(chain)
      }
    }
  })

  it('parses a session account', () => {
    expect(
      parseSessionAccount(
        `${SOLANA_CAIP2.devnet}:7S3P4HxJpyyigGzodYwHtCxZyUQe`,
      ),
    ).toEqual({
      caip2: SOLANA_CAIP2.devnet,
      address: '7S3P4HxJpyyigGzodYwHtCxZyUQe',
    })
    expect(parseSessionAccount('eip155:1:0xabc')).toBeUndefined()
    expect(parseSessionAccount('solana:x')).toBeUndefined()
  })
})
