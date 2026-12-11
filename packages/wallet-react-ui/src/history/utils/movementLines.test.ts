import type {
  TransactionHistoryApproval,
  TransactionHistoryTransfer,
} from '@zerodev/wallet-data'
import { TRANSACTION_HISTORY_TRANSACTION_FIXTURES as FIXTURES } from '@zerodev/wallet-data/fixtures'
import { describe, expect, it } from 'vitest'
import { NFT_ADDRESS, quantity, sendTx, USDC } from '../fixtures'
import {
  approvalLine,
  isRevoke,
  movementLines,
  transferLine,
} from './movementLines'

const nft = { address: NFT_ADDRESS, tokenId: '42' }

describe('transferLine', () => {
  it.each([
    ['out', '−3 USDC'],
    ['self', '−3 USDC'],
    ['in', '+3 USDC'],
  ] as const)('signs a token %s transfer', (direction, text) => {
    const transfer: TransactionHistoryTransfer = {
      kind: 'token',
      direction,
      token: USDC,
      quantity: quantity(3, 6),
    }
    expect(transferLine(transfer)).toBe(text)
  })

  it('names an NFT, or falls back to its token id', () => {
    const base = {
      kind: 'nft',
      direction: 'in',
      quantity: quantity(1, 0),
    } as const
    expect(
      transferLine({ ...base, nft: { ...nft, name: 'ZeroDev Pass' } }),
    ).toBe('+ZeroDev Pass')
    expect(transferLine({ ...base, nft })).toBe('+#42')
  })

  it('appends the count to an NFT moved in quantity', () => {
    expect(
      transferLine({
        kind: 'nft',
        direction: 'in',
        quantity: quantity(5, 0),
        nft: { ...nft, name: 'Bonfires NFT' },
      }),
    ).toBe('+Bonfires NFT ×5')
  })

  it('says Unknown token for a token without a symbol', () => {
    const { symbol: _, ...token } = USDC
    expect(
      transferLine({
        kind: 'token',
        direction: 'out',
        token,
        quantity: quantity(3, 6),
      }),
    ).toBe('−3 Unknown token')
  })
})

describe('approvalLine', () => {
  const token = (float: number): TransactionHistoryApproval => ({
    kind: 'token',
    token: USDC,
    quantity: quantity(float, 6),
  })

  it('reads a token allowance of 0 as a revoke', () => {
    expect(approvalLine(token(5))).toBe('Approved 5 USDC')
    expect(approvalLine(token(0))).toBe('Revoked USDC')
    expect(isRevoke(token(0))).toBe(true)
    expect(isRevoke(token(5))).toBe(false)
  })

  it('names an approved NFT', () => {
    expect(approvalLine({ kind: 'nft', nft, revoked: false })).toBe(
      'Approved #42',
    )
  })

  // ERC-721 approve(address(0), id) clears the token's approval.
  it('reads a cleared NFT approval as a revoke', () => {
    const cleared: TransactionHistoryApproval = {
      kind: 'nft',
      nft,
      revoked: true,
    }
    expect(approvalLine(cleared)).toBe('Revoked #42')
    expect(isRevoke(cleared)).toBe(true)
  })

  it('reads a cancelled collection approval as a revoke', () => {
    const collection = { name: 'Heroes of Valdir' }
    expect(
      approvalLine({ kind: 'collection', collection, revoked: false }),
    ).toBe('Approved all Heroes of Valdir')
    expect(
      approvalLine({ kind: 'collection', collection, revoked: true }),
    ).toBe('Revoked all Heroes of Valdir')
  })

  it('still reads when the collection has no name', () => {
    expect(
      approvalLine({ kind: 'collection', collection: {}, revoked: false }),
    ).toBe('Approved all NFTs in a collection')
  })
})

describe('movementLines', () => {
  it('lists the transfers in the response order, then the approvals', () => {
    const lines = movementLines(FIXTURES.execute)
    expect(lines.map((line) => line.text)).toEqual([
      expect.stringMatching(/^−.* USDT0$/),
      expect.stringMatching(/^\+.* ETH$/),
      expect.stringMatching(/^Approved .* USDT0$/),
      'Revoked USDT0',
    ])
    expect(lines.map((line) => line.role)).toEqual([
      'To',
      'From',
      'Spender',
      'Spender',
    ])
    expect(lines[2]?.address).toBe(FIXTURES.execute.approvals?.[0]?.spender)
  })

  it('calls the spender of a collection approval its operator', () => {
    expect(movementLines(FIXTURES.approveCollection)).toMatchObject([
      {
        text: 'Approved all Heroes of Valdir',
        role: 'Operator',
        address: '0x1e0049783f008a0085193e00003d00cd54003c71',
      },
    ])
  })

  it('leaves the address out when the response has none', () => {
    const transfer: TransactionHistoryTransfer = {
      kind: 'token',
      direction: 'self',
      token: USDC,
      quantity: quantity(3, 6),
    }
    const [line] = movementLines({ ...sendTx, transfers: [transfer] })
    expect(line).not.toHaveProperty('address')
  })

  it('leaves the zero address off a mint and a burn', () => {
    const minted = movementLines(FIXTURES.mintManyNfts).filter(
      (line) => line.role === 'From',
    )
    expect(minted.length).toBeGreaterThan(0)
    for (const line of minted) expect(line).not.toHaveProperty('address')
    for (const line of movementLines(FIXTURES.burn)) {
      expect(line).not.toHaveProperty('address')
    }
  })

  // approve(address(0), id) clears the approval, so there is no spender.
  it('reads a cleared NFT approval as a revoke with no spender', () => {
    const [line] = movementLines(FIXTURES.approveNft)
    expect(line?.text).toMatch(/^Revoked /)
    expect(line?.role).toBe('Spender')
    expect(line?.address).toBeUndefined()
  })

  it('is empty for a transaction from an older Data API', () => {
    expect(movementLines(sendTx)).toEqual([])
  })
})
