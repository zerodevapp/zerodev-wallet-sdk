import type {
  TransactionHistoryOperation,
  TransactionHistoryStatus,
} from '@zerodev/wallet-data'
import { TRANSACTION_HISTORY_TRANSACTION_FIXTURES as GOLDEN } from '@zerodev/wallet-data/fixtures'
import { describe, expect, it } from 'vitest'
import {
  approveCollectionTx,
  approveTx,
  approveUnlimitedTx,
  deployTx,
  NFT_ADDRESS,
  nftMintTx,
  nftSwapTx,
  paidMintTx,
  quantity,
  receiveTx,
  revokeTx,
  sendTx,
  swapTx,
  USDC,
  unknownStatusTx,
  unparsedWithoutTimestamp,
  unparsedWithTimestamp,
} from '../fixtures'
import type { TxHistoryStatus } from '../types'
import {
  formatQuantity,
  formatTokenId,
  headlineAmounts,
  toTxHistoryEntry,
} from './toTxHistoryEntry'

const OPERATIONS: Record<
  TransactionHistoryOperation,
  { title: string; icon: string }
> = {
  approve: { title: 'Approved', icon: 'patchCheck' },
  bid: { title: 'Placed bid', icon: 'tags' },
  burn: { title: 'Burned', icon: 'flame' },
  claim: { title: 'Claimed', icon: 'lighting' },
  delegate: { title: 'Delegated', icon: 'user' },
  deploy: { title: 'Deployed contract', icon: 'bezierCurve' },
  deposit: { title: 'Deposited', icon: 'circleArrowDown' },
  execute: { title: 'Executed', icon: 'transactionOutline' },
  mint: { title: 'Minted', icon: 'stars' },
  receive: { title: 'Received', icon: 'circleArrowDown' },
  revoke: { title: 'Revoked', icon: 'x' },
  revoke_delegation: { title: 'Revoked delegation', icon: 'x' },
  send: { title: 'Sent', icon: 'circleArrowUp' },
  swap: { title: 'Swapped', icon: 'arrowSwapHorizontalOutline' },
  withdraw: { title: 'Withdrew', icon: 'circleArrowUp' },
  other: { title: 'Transaction', icon: 'transactionOutline' },
}

const STATUSES: Record<TransactionHistoryStatus, TxHistoryStatus> = {
  pending: 'Pending',
  success: 'Success',
  failed: 'Failed',
  unknown: 'Unknown',
}

describe('toTxHistoryEntry', () => {
  it.each(Object.entries(OPERATIONS))(
    '%s with no asset maps to its verb and icon',
    (operation, expected) => {
      const entry = toTxHistoryEntry({
        ...deployTx,
        operation: operation as TransactionHistoryOperation,
      })
      expect(entry?.title).toBe(expected.title)
      expect(entry?.icon).toBe(expected.icon)
      expect(entry && 'value' in entry).toBe(false)
    },
  )

  it.each(Object.entries(STATUSES))(
    'status %s maps to %s',
    (status, expected) => {
      const entry = toTxHistoryEntry({
        ...sendTx,
        status: status as TransactionHistoryStatus,
      })
      expect(entry?.status).toBe(expected)
    },
  )

  it('titles a token transfer with its symbol and values it by quantity', () => {
    expect(toTxHistoryEntry(sendTx)).toMatchObject({
      id: sendTx.id,
      icon: 'circleArrowUp',
      title: 'Sent USDC',
      value: '25 USDC',
      unit: 'USDC',
      imageUri: 'https://cdn.zerion.io/usdc.png',
      status: 'Success',
      timestampMs: sendTx.timestamp * 1000,
      transaction: sendTx,
    })
    expect(toTxHistoryEntry(receiveTx)?.value).toBe('0.5 ETH')
  })

  it('calls a token without a symbol "Unknown token"', () => {
    const { symbol: _symbol, ...token } = USDC
    const entry = toTxHistoryEntry({ ...sendTx, token })
    expect(entry?.title).toBe('Sent')
    expect(entry?.value).toBe('25 Unknown token')
  })

  it('names the bid when there is an asset and stands alone without one', () => {
    expect(toTxHistoryEntry({ ...sendTx, operation: 'bid' })?.title).toBe(
      'Bid on USDC',
    )
    expect(toTxHistoryEntry({ ...deployTx, operation: 'bid' })?.title).toBe(
      'Placed bid',
    )
  })

  it('passes the item chain through', () => {
    expect(toTxHistoryEntry(sendTx)?.chain).toBe(sendTx.chain)
  })

  it('titles a swap with both symbols and values it by the destination side', () => {
    const entry = toTxHistoryEntry(swapTx)
    expect(entry?.title).toBe('Swapped ETH → USDC')
    expect(entry?.value).toBe('2,498.12 USDC')
  })

  it('values a swap without a destination by its source side', () => {
    const { destToken: _t, destQuantity: _q, ...oneSided } = swapTx
    const entry = toTxHistoryEntry(oneSided)
    expect(entry?.title).toBe('Swapped ETH')
    expect(entry?.value).toBe('1 ETH')
  })

  describe('several assets on the side the row describes', () => {
    it('names both when there are two, with a stack and no value', () => {
      const entry = toTxHistoryEntry(GOLDEN.batchSendMixed)
      expect(entry?.title).toBe('Sent ETH and USDC')
      expect(entry).not.toHaveProperty('value')
      expect(entry?.stack).toHaveLength(2)
      expect(entry?.stack?.[0]?.fallback).toEqual({ text: 'ETH' })
      expect(entry?.stack?.[1]?.fallback).toEqual({ text: 'USDC' })
    })

    it('reads the incoming side when nothing left', () => {
      expect(toTxHistoryEntry(GOLDEN.receiveMany)?.title).toBe(
        'Received CRV and CVX',
      )
    })

    it('keeps one asset and its total for the same token to two addresses', () => {
      const entry = toTxHistoryEntry(GOLDEN.batchSend)
      expect(entry?.title).toBe('Sent ETH')
      expect(entry?.value).toBe('0.001 ETH')
      expect(entry).not.toHaveProperty('stack')
    })

    it('counts three or more', () => {
      const [eth, usdc] = GOLDEN.batchSendMixed.transfers ?? []
      if (!eth || !usdc || usdc.kind !== 'token') throw new Error('fixture')
      const third = {
        ...usdc,
        token: { ...usdc.token, symbol: 'DAI', address: '0xdai' },
      }
      const entry = toTxHistoryEntry({
        ...GOLDEN.batchSendMixed,
        transfers: [eth, usdc, third],
      })
      expect(entry?.title).toBe('Sent 3 assets')
      expect(entry?.stack).toHaveLength(2)
    })

    it('tells two NFTs with one token id apart by their contract', () => {
      const nft = (address: string) =>
        ({
          kind: 'nft',
          direction: 'out',
          quantity: quantity(1, 0),
          nft: { address, tokenId: '7' },
        }) as const
      const entry = toTxHistoryEntry({
        ...sendTx,
        transfers: [nft('0xaaa'), nft('0xbbb')],
      })
      expect(entry?.title).toBe('Sent 2 NFTs')
      expect(entry?.stack?.[0]?.fallback).toEqual({ icon: 'imageFill' })
    })

    it('lists what each asset amounted to, totalling one sent twice', () => {
      expect(headlineAmounts(GOLDEN.batchSendMixed)).toEqual([
        '0.0005 ETH',
        '1 USDC',
      ])
      const [eth, usdc] = GOLDEN.batchSendMixed.transfers ?? []
      if (!eth || !usdc) throw new Error('fixture')
      expect(
        headlineAmounts({
          ...GOLDEN.batchSendMixed,
          transfers: [eth, eth, usdc],
        }),
      ).toEqual(['0.001 ETH', '1 USDC'])
      expect(headlineAmounts(GOLDEN.batchSend)).toEqual([])
    })

    it('keeps a swap as Swapped A → B', () => {
      const entry = toTxHistoryEntry(GOLDEN.swapNftForToken)
      expect(entry?.title).toBe('Swapped NFT → WETH')
      expect(entry).not.toHaveProperty('stack')
    })

    it('does not count approvals', () => {
      const entry = toTxHistoryEntry(GOLDEN.execute)
      expect(entry).not.toHaveProperty('stack')
      expect(entry?.value).toBeDefined()
    })
  })

  it('gives a token its whole symbol as the fallback', () => {
    expect(toTxHistoryEntry(sendTx)?.fallback).toEqual({ text: 'USDC' })
  })

  it('gives a row without an asset no fallback', () => {
    expect(toTxHistoryEntry(deployTx)).not.toHaveProperty('fallback')
  })

  it('renders an NFT with the operation icon, a glyph fallback and its name', () => {
    const entry = toTxHistoryEntry(nftMintTx)
    expect(entry).toMatchObject({
      icon: 'stars',
      fallback: { icon: 'imageFill' },
      title: 'Minted NFT',
      value: 'ZeroDev Pass',
    })
    expect(entry && 'unit' in entry).toBe(false)
  })

  it('falls back to the token id for an unnamed NFT', () => {
    const entry = toTxHistoryEntry({
      ...nftMintTx,
      nft: { address: NFT_ADDRESS, tokenId: '42' },
    })
    expect(entry?.value).toBe('#42')
  })

  it('shortens a hash-length token id in the middle', () => {
    const tokenId =
      '7463162001623910943986643725172978304434114419376994332435389642745445351428'
    const entry = toTxHistoryEntry({
      ...nftMintTx,
      nft: { address: NFT_ADDRESS, tokenId },
    })
    expect(entry?.value).toBe('#74631620…351428')
    expect(formatTokenId('1234567890123456')).toBe('#1234567890123456')
  })

  it('appends the count to an NFT held in quantity', () => {
    const entry = toTxHistoryEntry({
      ...nftMintTx,
      nft: { address: NFT_ADDRESS, tokenId: '0', name: 'Bonfires NFT' },
      quantity: quantity(5, 0),
    })
    expect(entry?.value).toBe('Bonfires NFT ×5')
    expect(
      toTxHistoryEntry({ ...nftMintTx, quantity: quantity(1, 0) })?.value,
    ).toBe('ZeroDev Pass')
  })

  it('headlines a paid mint with the NFT that came in', () => {
    expect(toTxHistoryEntry(paidMintTx)).toMatchObject({
      icon: 'stars',
      fallback: { icon: 'imageFill' },
      title: 'Minted NFT',
      value: 'Bonfires NFT ×5',
    })
  })

  it('titles a swap out of an NFT with both sides', () => {
    const entry = toTxHistoryEntry(nftSwapTx)
    expect(entry?.title).toBe('Swapped NFT → ETH')
    expect(entry?.value).toBe('0.027 ETH')
    expect(entry?.icon).toBe('arrowSwapHorizontalOutline')
  })

  it('values an approval by its allowance', () => {
    const entry = toTxHistoryEntry(approveTx)
    expect(entry?.title).toBe('Approved USDC')
    expect(entry?.value).toBe('25 USDC')
  })

  it('shows Unlimited for a max-uint approval', () => {
    expect(toTxHistoryEntry(approveUnlimitedTx)?.value).toBe('Unlimited USDC')
  })

  it('shows the bare unit for a revoke', () => {
    const entry = toTxHistoryEntry(revokeTx)
    expect(entry?.title).toBe('Revoked USDC')
    expect(entry?.value).toBe('USDC')
  })

  it('values a collection approval by the collection name', () => {
    const entry = toTxHistoryEntry(approveCollectionTx)
    expect(entry?.title).toBe('Approved collection')
    expect(entry?.value).toBe('Heroes of Valdir')
    expect(entry?.icon).toBe('patchCheck')
  })

  it('leaves value out when a token has no quantity', () => {
    const { quantity: _q, ...noQuantity } = approveTx
    const entry = toTxHistoryEntry(noQuantity)
    expect(entry?.title).toBe('Approved USDC')
    expect(entry && 'value' in entry).toBe(false)
  })

  it('leaves value out for a deploy', () => {
    const entry = toTxHistoryEntry(deployTx)
    expect(entry?.title).toBe('Deployed contract')
    expect(entry && 'value' in entry).toBe(false)
  })

  it('keeps an unknown-status transaction selectable', () => {
    expect(toTxHistoryEntry(unknownStatusTx)).toMatchObject({
      status: 'Unknown',
      transaction: unknownStatusTx,
    })
  })

  it('maps an unparsed item with a timestamp to an inert row', () => {
    const entry = toTxHistoryEntry(unparsedWithTimestamp)
    expect(entry).toEqual({
      id: unparsedWithTimestamp.txHash,
      txHash: unparsedWithTimestamp.txHash,
      icon: 'question',
      title: 'Unknown transaction',
      chain: unparsedWithTimestamp.chain,
      status: 'Unknown',
      timestampMs: (unparsedWithTimestamp.timestamp ?? 0) * 1000,
    })
  })

  it('names the network "Unknown network" for an unparsed item without a chain', () => {
    const { chain: _c, ...chainless } = unparsedWithTimestamp
    expect(toTxHistoryEntry(chainless)?.chain).toEqual({
      name: 'Unknown network',
    })
  })

  it('drops an unparsed item without a timestamp', () => {
    expect(toTxHistoryEntry(unparsedWithoutTimestamp)).toBeUndefined()
  })
})

describe('formatQuantity', () => {
  it.each([
    [0, '0'],
    [0.000000000000000001, '<0.000001'],
    [0.000001234567, '0.000001235'],
    [0.1234567, '0.1235'],
    [7.654321, '7.6543'],
    [99.99, '99.99'],
    [1234.56789, '1,234.57'],
    [999999.99, '999,999.99'],
    [123456789012.12, '123.46B'],
  ])('formats %s as %s', (float, expected) => {
    expect(formatQuantity(quantity(float, 18))).toBe(expected)
  })
})
