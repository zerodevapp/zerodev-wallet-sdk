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
