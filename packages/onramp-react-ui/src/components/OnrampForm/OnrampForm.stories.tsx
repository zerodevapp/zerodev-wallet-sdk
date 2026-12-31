import type { Meta, StoryObj } from '@storybook/react-vite'
import { Screen } from '@zerodev/react-ui'
import {
  mockApi,
  OPTIONS,
  options,
  QUOTES,
  quote,
  SESSIONS,
  STATUS,
  session,
  waiting,
} from '../../stories/fixtures'
import { OnrampForm } from './index'

const meta: Meta<typeof OnrampForm> = {
  title: 'Onramp/OnrampForm',
  component: OnrampForm,
  parameters: { layout: 'centered' },
  decorators: [
    (Story) => (
      <Screen>
        <Story />
      </Screen>
    ),
  ],
  args: {
    baseUrl: 'https://data-api.example',
    projectId: 'project',
    environment: 'sandbox',
    walletAddress: '0x0f7825ca1fb359e3914b6ce61f370e776c8ca87b',
  },
  beforeEach: mockApi({
    [OPTIONS]: Response.json(options),
    // The offer follows what was asked for, so every picker change has an answer.
    [QUOTES]: (body) =>
      Response.json({ quotes: [{ ...quote, ...(body as object) }] }),
    [SESSIONS]: session,
    [STATUS]: waiting,
  }),
}

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

/** Without `walletAddress` the user pastes one. */
export const PastedAddress: Story = { args: { walletAddress: undefined } }

/** One token: it is shown, but there is nothing to pick. */
export const OneToken: Story = {
  args: {
    tokens: [
      {
        chainId: 42161,
        address: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831',
      },
    ],
  },
}

export const AmountTooLow: Story = {
  beforeEach: mockApi({
    [OPTIONS]: Response.json(options),
    [QUOTES]: Response.json(
      {
        error: 'The amount is below the minimum of 5.00 USD.',
        reason: 'amount_too_low',
      },
      { status: 400 },
    ),
  }),
}

export const NotAvailable: Story = {
  beforeEach: mockApi({
    [OPTIONS]: Response.json({ ...options, paymentMethods: [], tokens: [] }),
  }),
}
