import type { Meta, StoryObj } from '@storybook/react-vite'

import { InfoCard } from '.'

const meta = {
  title: 'InfoCard',
  component: InfoCard,
  parameters: {
    layout: 'centered',
  },
  tags: ['autodocs'],
  args: {
    title: '0.05 ETH',
    subtitle: '$175.00 USD',
    imageSource: 'https://img.icons8.com/color/1200/ethereum.jpg',
  },
  decorators: [
    (Story) => (
      <div style={{ width: 320 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof InfoCard>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const WithChainBadge: Story = {
  args: {
    title: '$250.00 USD',
    subtitle: '250.00 USDT',
    imageSource: 'https://cryptologos.cc/logos/tether-usdt-logo.png',
    chainIconUrl: 'https://cryptologos.cc/logos/ethereum-eth-logo.png',
  },
}

export const Truncated: Story = {
  args: {
    truncate: true,
    title:
      '#115792089237316195423570985008687907853269984665640564039457584007913129639935',
    subtitle: 'A collection with a very long name that does not fit the card',
  },
}
