import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import { OnrampPicker } from './OnrampPicker'

const meta: Meta<typeof OnrampPicker> = {
  title: 'Onramp/OnrampPicker',
  component: OnrampPicker,
  parameters: { layout: 'centered' },
  args: {
    label: 'Country',
    value: 'US',
    items: [
      { code: 'KW', name: 'Kuwait' },
      { code: 'US', name: 'United States' },
    ],
  },
  render: function Render(args) {
    const [value, setValue] = useState(args.value)
    return <OnrampPicker {...args} value={value} onChange={setValue} />
  },
}

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

/** Shown, but not clickable. */
export const OneChoice: Story = {
  args: { items: [{ code: 'US', name: 'United States' }] },
}

/** The small trigger of a detail row, with a logo per item. */
export const Inline: Story = {
  args: {
    variant: 'inline',
    label: 'Payment method',
    value: 'CREDIT_DEBIT_CARD',
    items: [
      { code: 'CREDIT_DEBIT_CARD', name: 'Credit & Debit Card' },
      { code: 'APPLE_PAY', name: 'Apple Pay' },
    ],
  },
}

/** The token pill of the amount card: symbol in the pill, chain in the list. */
export const Tokens: Story = {
  args: {
    label: 'Token',
    value: 'USDC_ARBITRUM',
    items: [
      { code: 'USDC_ARBITRUM', name: 'USDC', subtitle: 'Arbitrum' },
      { code: 'ETH_BASE', name: 'ETH', subtitle: 'Base' },
    ],
  },
}
