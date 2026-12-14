import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { TransactionHistoryTransaction } from '@zerodev/wallet-data'
import { TRANSACTION_HISTORY_TRANSACTION_FIXTURES as FIXTURES } from '@zerodev/wallet-data/fixtures'
import { afterEach, describe, expect, it } from 'vitest'
import { shortenHex } from '../../shared/utils/common'
import {
  approveUnlimitedTx,
  deployTx,
  ETH,
  failedTx,
  NFT_ADDRESS,
  nftMintTx,
  paidMintTx,
  pendingTx,
  revokeTx,
  sendTx,
  swapTx,
  USDC,
  unknownStatusTx,
} from '../fixtures'
import { TransactionDetails } from './TransactionDetails'

afterEach(cleanup)

function withoutExplorer(
  tx: TransactionHistoryTransaction,
): TransactionHistoryTransaction {
  const { explorerTxUrl: _, ...chain } = tx.chain
  return { ...tx, chain }
}

describe('TransactionDetails', () => {
  it('renders a send with its hero, fee, and network', () => {
    render(<TransactionDetails transaction={sendTx} />)
    expect(screen.getByText('Sent USDC')).toBeDefined()
    expect(screen.getByText('25 USDC')).toBeDefined()
    expect(screen.getByText('$25.00')).toBeDefined()
    expect(screen.getByText('0.00021 ETH ($0.53)')).toBeDefined()
    expect(screen.getAllByText('Ethereum Sepolia').length).toBeGreaterThan(0)
    expect(screen.getByText('Success')).toBeDefined()
    expect(screen.getByText('Confirmed on Ethereum Sepolia')).toBeDefined()
  })

  it('hides every chain icon that fails to load and keeps the chain name', () => {
    const iconUri = 'https://x/chain.png'
    const { container } = render(
      <TransactionDetails
        transaction={{ ...sendTx, chain: { ...sendTx.chain, iconUri } }}
      />,
    )
    const icons = () => container.querySelectorAll(`img[src="${iconUri}"]`)
    expect(icons().length).toBeGreaterThan(1)
    for (const icon of Array.from(icons())) fireEvent.error(icon)
    expect(icons()).toHaveLength(0)
    expect(screen.getAllByText('Ethereum Sepolia').length).toBeGreaterThan(0)
  })

  it('renders a swap hero on the destination side and both cards', () => {
    render(<TransactionDetails transaction={swapTx} />)
    expect(screen.getAllByText('2,498.12 USDC')).toHaveLength(2)
    expect(screen.getByText('1 ETH')).toBeDefined()
    expect(screen.getByText('$2,500.00')).toBeDefined()
    expect(screen.getByText('2.5 USDC ($2.50)')).toBeDefined()
  })

  it('renders an NFT mint with the NFT as the hero and no token amount', () => {
    const { container } = render(<TransactionDetails transaction={nftMintTx} />)
    expect(screen.getByText('ZeroDev Pass')).toBeDefined()
    expect(screen.getByText('#42')).toBeDefined()
    expect(
      container.querySelector('img[src="https://cdn.zerion.io/nft/42.png"]'),
    ).not.toBeNull()
    expect(screen.queryAllByText(/^[\d.,]+ [A-Z]+$/)).toHaveLength(0)
    expect(screen.getByText('Transaction details')).toBeDefined()
    expect(screen.getByText('Confirmed on Ethereum Sepolia')).toBeDefined()
  })

  it('renders a paid mint with the NFT hero and a card for each side', () => {
    const { container } = render(
      <TransactionDetails transaction={paidMintTx} />,
    )
    expect(screen.getAllByText('Bonfires NFT ×5')).toHaveLength(2)
    expect(screen.getAllByText('#0')).toHaveLength(2)
    expect(screen.getByText('0.5 ETH')).toBeDefined()
    expect(screen.getByText('$1,250.00')).toBeDefined()
    expect(
      container.querySelectorAll(
        'img[src="https://cdn.zerion.io/nft/bonfires.png"]',
      ),
    ).toHaveLength(2)
  })

  it('shows the token id under the hero whatever the NFT name contains', () => {
    render(
      <TransactionDetails
        transaction={{
          ...nftMintTx,
          nft: { address: NFT_ADDRESS, tokenId: '1974', name: 'Rexy #1974' },
        }}
      />,
    )
    expect(screen.getByText('Rexy #1974')).toBeDefined()
    expect(screen.getByText('#1974')).toBeDefined()
  })

  it('shows only the token id when the NFT has no name', () => {
    render(
      <TransactionDetails
        transaction={{
          ...nftMintTx,
          nft: { address: NFT_ADDRESS, tokenId: '42' },
        }}
      />,
    )
    expect(screen.getAllByText('#42')).toHaveLength(1)
  })

  it('headlines an asset-less transaction with its operation in the hero', () => {
    const { container } = render(<TransactionDetails transaction={deployTx} />)
    expect(screen.getAllByText('Deployed contract')).toHaveLength(1)
    // The root vitest config has no svgr, so Icon renders a non-<svg> element
    // there; assert the fallback slot is filled instead of its tag.
    expect(
      container.querySelector('.zd\\:pt-7 .zd\\:inset-0')?.childElementCount,
    ).toBe(1)
  })

  it('shows a placeholder in the tile and the address in the table for a bare token', () => {
    const { symbol: _s, imageUri: _i, ...token } = USDC
    render(<TransactionDetails transaction={{ ...sendTx, token }} />)
    expect(screen.getByText('?')).toBeDefined()
    expect(screen.getByText('0x1c7d...7238')).toBeDefined()
    expect(screen.getByText('25 Unknown token')).toBeDefined()
  })

  it('draws the glyph, not text, in the hero of an NFT without an image', () => {
    const { container } = render(
      <TransactionDetails
        transaction={{
          ...nftMintTx,
          nft: { address: NFT_ADDRESS, tokenId: '9950', name: '#9950 NFT' },
        }}
      />,
    )
    expect(screen.queryByText('#N')).toBeNull()
    expect(
      container.querySelector('.zd\\:pt-7 .zd\\:inset-0')?.childElementCount,
    ).toBe(1)
  })

  it('draws the same fallback in the side cards as in the hero', () => {
    const { imageUri: _e, ...eth } = ETH
    const { imageUri: _u, ...usdc } = USDC
    render(
      <TransactionDetails
        transaction={{ ...swapTx, token: eth, destToken: usdc }}
      />,
    )
    // USDC is the headline: once in the hero, once in its card.
    expect(screen.getAllByText('USDC')).toHaveLength(2)
    expect(screen.getAllByText('ETH')).toHaveLength(1)
  })

  describe('transfers and approvals', () => {
    it('lists every transfer and approval when there are several', () => {
      render(<TransactionDetails transaction={FIXTURES.execute} />)
      expect(screen.getByText('Transfers')).toBeDefined()
      expect(screen.getByText(/^−.* USDT0$/)).toBeDefined()
      expect(screen.getByText(/^\+.* ETH$/)).toBeDefined()
      expect(screen.getByText(/^Approved .* USDT0$/)).toBeDefined()
      expect(screen.getByText('Revoked USDT0')).toBeDefined()
      expect(screen.getByText('from 0x6a00...1068')).toBeDefined()
      expect(screen.getAllByText('to 0x6a00...1068')).toHaveLength(2)
    })

    it('lists both recipients of a batch', () => {
      render(<TransactionDetails transaction={FIXTURES.batchSend} />)
      const [first, second] = FIXTURES.batchSend.transfers ?? []
      expect(screen.getByText('Transfers')).toBeDefined()
      expect(screen.getAllByText('−0.0005 ETH')).toHaveLength(2)
      for (const transfer of [first, second]) {
        expect(
          screen.getByText(`to ${shortenHex(transfer?.counterparty ?? '')}`),
        ).toBeDefined()
      }
    })

    it('shows the recipient of a single transfer as a details row', () => {
      render(<TransactionDetails transaction={FIXTURES.send} />)
      expect(screen.queryByText('Transfers')).toBeNull()
      expect(screen.getByText('To')).toBeDefined()
      expect(
        screen.getByText(
          shortenHex(FIXTURES.send.transfers?.[0]?.counterparty ?? ''),
        ),
      ).toBeDefined()
    })

    it('shows the operator of a collection approval', () => {
      render(<TransactionDetails transaction={FIXTURES.approveCollection} />)
      expect(screen.queryByText('Transfers')).toBeNull()
      expect(screen.getByText('Operator')).toBeDefined()
      expect(screen.getByText('0x1e00...3c71')).toBeDefined()
    })

    it('headlines several assets with every amount, under the title', () => {
      render(<TransactionDetails transaction={FIXTURES.batchSendMixed} />)
      expect(screen.getAllByText('Sent ETH and USDC')).toHaveLength(1)
      expect(screen.getByText('0.0005 ETH, 1 USDC')).toBeDefined()
      expect(screen.getAllByText('−0.0005 ETH')).toHaveLength(1)
      expect(screen.getAllByText('−1 USDC')).toHaveLength(1)
    })

    it('shrinks the headline as the list of amounts grows', () => {
      render(<TransactionDetails transaction={FIXTURES.batchSendMixed} />)
      expect(screen.getByText('0.0005 ETH, 1 USDC').className).toContain(
        'zd:text-h2',
      )
      cleanup()
      render(<TransactionDetails transaction={FIXTURES.receiveMany} />)
      expect(
        screen.getByText('24,429.78 CRV, 24.4298 CVX').className,
      ).toContain('zd:text-h3')
    })

    it('leaves the section out when it would repeat the two side cards', () => {
      render(<TransactionDetails transaction={FIXTURES.mintNftQuantity} />)
      expect(screen.queryByText('Transfers')).toBeNull()
      cleanup()
      render(<TransactionDetails transaction={FIXTURES.swapTwoSided} />)
      expect(screen.queryByText('Transfers')).toBeNull()
    })

    it('keeps the section when a swap moved more than its two sides', () => {
      // An NFT sale that also pays a marketplace fee: three transfers.
      render(<TransactionDetails transaction={FIXTURES.swapNftForToken} />)
      expect(screen.getByText('Transfers')).toBeDefined()
    })

    it('shows neither for a transaction without transfers or approvals', () => {
      render(<TransactionDetails transaction={deployTx} />)
      expect(screen.queryByText('Transfers')).toBeNull()
      expect(screen.queryByText('To')).toBeNull()
    })
  })

  it('renders an allowance without a USD line', () => {
    render(<TransactionDetails transaction={approveUnlimitedTx} />)
    expect(screen.getByText('Unlimited USDC')).toBeDefined()
    expect(screen.queryByText(/^\$/)).toBeNull()
    cleanup()
    render(<TransactionDetails transaction={revokeTx} />)
    expect(screen.getByText('USDC')).toBeDefined()
    expect(screen.queryByText('$0.00')).toBeNull()
  })

  it.each([
    [failedTx, 'Failed', 'Failed on Ethereum Sepolia'],
    [pendingTx, 'Pending', 'Confirming on Ethereum Sepolia'],
    [unknownStatusTx, 'Unknown', 'Status unknown'],
  ] as const)(
    'renders %#: status %s with progress "%s"',
    (tx, status, progress) => {
      render(<TransactionDetails transaction={tx} />)
      expect(screen.getByText(status)).toBeDefined()
      expect(screen.getByText(progress)).toBeDefined()
    },
  )

  it('links the hash to the explorer when the chain has an explorer URL', () => {
    render(<TransactionDetails transaction={sendTx} />)
    const links = screen.getAllByRole('link')
    expect(links).toHaveLength(2)
    for (const link of links) {
      expect(link.getAttribute('href')).toBe(sendTx.chain.explorerTxUrl)
      expect(link.getAttribute('target')).toBe('_blank')
    }
  })

  it('renders the hash as plain text without an explorer URL', () => {
    render(<TransactionDetails transaction={withoutExplorer(sendTx)} />)
    expect(screen.queryAllByRole('link')).toHaveLength(0)
    expect(screen.getByText('0x0000...0001')).toBeDefined()
  })
})
