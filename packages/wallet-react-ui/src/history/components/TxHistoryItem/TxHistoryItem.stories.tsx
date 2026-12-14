import type { Meta, StoryObj } from '@storybook/react-vite'

import { TxHistoryItem, TxHistoryItemSkeleton } from '.'

const SEPOLIA = {
  name: 'Ethereum Sepolia',
  iconUri:
    'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/info/logo.png',
}

const meta = {
  title: 'History/TxHistoryItem',
  component: TxHistoryItem,
  parameters: {
    layout: 'centered',
  },
  tags: ['autodocs'],
  argTypes: {
    status: {
      control: 'select',
      options: ['Pending', 'Success', 'Failed', 'Unknown'],
    },
  },
  args: {
    icon: 'circleArrowUp',
    title: 'Sent USDC',
    chain: SEPOLIA,
    status: 'Success',
  },
  decorators: [
    (Story) => (
      <div style={{ width: 352 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TxHistoryItem>

export default meta
type Story = StoryObj<typeof meta>

export const Sent: Story = {
  args: {
    value: '25 USDC',
  },
}

export const Swap: Story = {
  args: {
    icon: 'arrowSwapHorizontalOutline',
    title: 'Swapped ETH → USDC',
    value: '2,343 USDC',
    unit: 'USDC',
    status: 'Pending',
  },
}

export const WithAssetImage: Story = {
  args: {
    icon: 'circleArrowDown',
    title: 'Received USDC',
    value: '25 USDC',
    unit: 'USDC',
    imageUri:
      'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48/logo.png',
  },
}

export const BrokenAssetImage: Story = {
  args: {
    icon: 'circleArrowDown',
    title: 'Received USDC',
    value: '25 USDC',
    unit: 'USDC',
    imageUri: 'https://example.invalid/missing.png',
    fallback: { text: 'USDC' },
  },
}

/** A token without an image: its symbol, with the operation as a badge. */
export const TokenWithoutImage: Story = {
  args: {
    icon: 'stars',
    title: 'Minted TST',
    value: '500 TST',
    unit: 'TST',
    fallback: { text: 'TST' },
  },
}

/** A symbol too long for the tile is clipped, not shortened. */
export const LongSymbolWithoutImage: Story = {
  args: {
    icon: 'circleArrowDown',
    title: 'Received iREETpmUSD',
    value: '12 iREETpmUSD',
    unit: 'iREETpmUSD',
    fallback: { text: 'iREETpmUSD' },
  },
}

/** Fallback text by symbol length: up to five characters are shown whole,
 * a shorter symbol larger, and a longer one is cut at the edge. */
export const SymbolFallbacks: Story = {
  render: (args) => (
    <div className="zd:flex zd:flex-col">
      {['ETH', 'USDC', 'USDT0', 'WBTC', 'stETH', 'iREETpmUSD'].map((symbol) => (
        <TxHistoryItem
          key={symbol}
          {...args}
          icon="circleArrowDown"
          title={`Received ${symbol}`}
          fallback={{ text: symbol }}
        />
      ))}
      {['ETH', 'USDC', 'USDT0', 'iREETpmUSD'].map((symbol) => (
        <TxHistoryItem
          key={symbol}
          {...args}
          icon="circleArrowDown"
          title={`Received ${symbol} and NFT`}
          stack={[
            { fallback: { text: symbol } },
            { fallback: { icon: 'imageFill' } },
          ]}
        />
      ))}
    </div>
  ),
}

/** An NFT without an image: the image glyph, with the operation as a badge. */
export const NftWithoutImage: Story = {
  args: {
    icon: 'stars',
    title: 'Minted NFT',
    value: '#9950 NFT',
    fallback: { icon: 'imageFill' },
  },
}

/** Two assets in one transaction: both in the title and the tile, no value. */
export const TwoAssets: Story = {
  args: {
    icon: 'circleArrowUp',
    title: 'Sent ETH and USDC',
    stack: [
      {
        imageUri:
          'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/info/logo.png',
        fallback: { text: 'ETH' },
      },
      {
        imageUri:
          'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48/logo.png',
        fallback: { text: 'USDC' },
      },
    ],
  },
}

/** Three or more assets, none with an image: a count and two fallbacks. */
export const ManyAssetsWithoutImages: Story = {
  args: {
    icon: 'circleArrowDown',
    title: 'Received 3 assets',
    stack: [
      { fallback: { text: 'USDT0' } },
      { fallback: { icon: 'imageFill' } },
    ],
  },
}

export const ReceivedNft: Story = {
  args: {
    icon: 'circleArrowDown',
    title: 'Received NFT',
    value: 'Bored Ape Yacht Club',
    fallback: { icon: 'imageFill' },
  },
}

export const LongValueTruncates: Story = {
  args: {
    icon: 'stars',
    title: 'Minted NFT',
    value: 'An exceptionally long collection name that cannot fit',
  },
}

export const NoValue: Story = {
  args: {
    icon: 'bezierCurve',
    title: 'Deployed contract',
  },
}

export const NoChainIcon: Story = {
  args: {
    value: '25 USDC',
    chain: { name: 'Ethereum Sepolia' },
  },
}

export const Failed: Story = {
  args: {
    value: '25 USDC',
    status: 'Failed',
  },
}

export const Unknown: Story = {
  args: {
    icon: 'question',
    title: 'Unknown transaction',
    status: 'Unknown',
  },
}

export const Skeleton: Story = {
  render: () => <TxHistoryItemSkeleton />,
}

export const LongSymbol: Story = {
  args: {
    icon: 'circleArrowDown',
    title: 'Received SUPERCALIFRAGILISTICEXPIALIDOCIOUS',
    value: '1,234.57 SUPERCALIFRAGILISTICEXPIALIDOCIOUS',
    unit: 'SUPERCALIFRAGILISTICEXPIALIDOCIOUS',
  },
}

export const LongValue: Story = {
  args: {
    icon: 'circleArrowDown',
    title: 'Received ETH',
    value: '0.000000000000000001 ETH',
    unit: 'ETH',
  },
}
