import type { Meta, StoryObj } from '@storybook/react-vite'
import type { OnrampStatus } from '@zerodev/data-api-contract'
import { Screen } from '@zerodev/react-ui'
import { PurchaseStatus } from './OnrampForm'
import {
  mockApi,
  options,
  quote,
  SESSION_ID,
  STATUS,
} from './OnrampForm.stories'

/** What the user sees after the provider opened. Each story's status lookup answers the same state. */
const meta: Meta<typeof PurchaseStatus> = {
  title: 'Onramp/PurchaseStatus',
  component: PurchaseStatus,
  parameters: { layout: 'centered' },
  decorators: [
    (Story) => (
      <Screen>
        <Story />
      </Screen>
    ),
  ],
  args: {
    purchase: {
      baseUrl: 'https://data-api.example',
      projectId: 'project',
      environment: 'sandbox',
      sessionId: SESSION_ID,
      quote,
      token: options.tokens[0]!,
      walletAddress: '0x0f7825ca1fb359e3914b6ce61f370e776c8ca87b',
      options,
    },
    onBack: () => {},
  },
}

export default meta
type Story = StoryObj<typeof meta>

const fixed = (status: OnrampStatus): Story => ({
  args: { initialStatus: status },
  beforeEach: mockApi({
    [STATUS]: Response.json({ status, transaction: null }),
  }),
})

/** The provider's tab is open and the user has not paid yet. */
export const Waiting = fixed('waiting')
/** Paid; the provider is sending the crypto. */
export const Pending = fixed('pending')
export const Completed = fixed('completed')
/** Not final: the user can try again with another card. */
export const Failed = fixed('failed')
