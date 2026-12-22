import type { Meta, StoryObj } from '@storybook/react-vite'
import type { OnrampOptions, OnrampQuote } from '@zerodev/data-api-contract'
import { Screen } from '@zerodev/react-ui'
import { OnrampForm } from './OnrampForm'

const logoUrls = { light: null, dark: null }
const options: OnrampOptions = {
  country: 'US',
  countries: [
    { code: 'KW', name: 'Kuwait', flagUrl: null },
    { code: 'US', name: 'United States', flagUrl: null },
  ],
  fiatCurrencies: [
    { code: 'USD', name: 'US Dollar', logoUrl: null },
    { code: 'KWD', name: 'Kuwaiti Dinar', logoUrl: null },
  ],
  defaultFiatCurrency: 'USD',
  paymentMethods: [
    {
      code: 'CREDIT_DEBIT_CARD',
      name: 'Credit & Debit Card',
      type: 'CARD',
      logoUrls,
    },
    {
      code: 'APPLE_PAY',
      name: 'Apple Pay',
      type: 'MOBILE_WALLET',
      logoUrls,
    },
  ],
  tokens: [
    {
      code: 'USDC_ARBITRUM',
      symbol: 'USDC',
      name: 'USD Coin',
      chainId: 42161,
      chainName: 'Arbitrum',
      address: '0xaf88d065e77c8cc2239327c5edb3a432268e5831',
      logoUrl: null,
    },
    {
      code: 'ETH_BASE',
      symbol: 'ETH',
      name: 'Ether',
      chainId: 8453,
      chainName: 'Base',
      address: '0x0000000000000000000000000000000000000000',
      logoUrl: null,
    },
  ],
  providers: [
    {
      code: 'TRANSAK',
      name: 'Transak',
      logoUrls,
      websiteUrl: null,
      supportUrl: null,
    },
  ],
}
const quote: OnrampQuote = {
  provider: 'TRANSAK',
  paymentMethod: 'CREDIT_DEBIT_CARD',
  fiatCurrency: 'USD',
  fiatAmount: 100,
  token: 'USDC_ARBITRUM',
  tokenAmount: '93.93',
  exchangeRate: 1.06,
  fees: { total: 6.07, provider: 4.99, network: null, partner: 1 },
  score: 88,
  lowKyc: false,
}

/** Answers the form's requests, so the stories need no server. */
function mockApi(answers: Record<string, Response>) {
  return () => {
    const original = window.fetch
    window.fetch = async (input, init) => {
      const { pathname } = new URL(
        input instanceof Request ? input.url : input,
        window.location.href,
      )
      const answer = answers[pathname]
      return answer ? answer.clone() : original(input, init)
    }
    return () => {
      window.fetch = original
    }
  }
}

const OPTIONS = '/v1/onramp/options'
const QUOTES = '/v1/onramp/quotes'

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
    [QUOTES]: Response.json({ quotes: [quote] }),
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
