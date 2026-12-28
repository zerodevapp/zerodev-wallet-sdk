import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as client from './client'
import { OnrampForm, type Purchase, PurchaseStatus } from './OnrampForm'

vi.mock('./client')

const USDC = '0xaf88d065e77c8cC2239327C5EDb3A432268e5831'
const props = {
  baseUrl: 'http://api.test',
  projectId: 'project',
  walletAddress: '0x0f7825ca1fb359e3914b6ce61f370e776c8ca87b',
}

const quote = (provider: string, tokenAmount: string) => ({
  provider,
  tokenAmount,
  paymentMethod: 'CREDIT_DEBIT_CARD',
  fiatCurrency: 'USD',
  fiatAmount: 100,
  token: 'USDC_ARBITRUM',
  exchangeRate: 1.06,
  fees: { total: 6.07, provider: 4.99, network: null, partner: 1 },
  score: 88,
  lowKyc: false,
})

beforeEach(() => {
  vi.mocked(client.getOnrampOptions).mockResolvedValue({
    country: 'US',
    countries: [{ code: 'US', name: 'United States', flagUrl: null }],
    fiatCurrencies: [{ code: 'USD', name: 'US Dollar', logoUrl: null }],
    defaultFiatCurrency: 'USD',
    paymentMethods: [
      {
        code: 'CREDIT_DEBIT_CARD',
        name: 'Card',
        type: 'CARD',
        logoUrls: { light: null, dark: null },
      },
    ],
    providers: [
      {
        code: 'TRANSAK',
        name: 'Transak',
        logoUrls: { light: null, dark: null },
        websiteUrl: null,
        supportUrl: null,
      },
    ],
    tokens: [
      {
        code: 'USDC_ARBITRUM',
        symbol: 'USDC',
        name: 'USD Coin',
        logoUrl: null,
        chainId: 42161,
        chainName: 'Arbitrum',
        address: USDC.toLowerCase(),
      },
    ],
  })
  vi.mocked(client.getOnrampQuotes).mockResolvedValue([
    quote('TRANSAK', '93.93'),
    quote('OTHER', '95'),
  ])
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

// "Continue" until there is a quote, then "Buy <symbol>".
const button = () =>
  screen.getByRole('button', { name: /^(Continue|Buy USDC)$/ })

it('shows the quote and enables Continue', async () => {
  render(<OnrampForm {...props} tokens={[{ chainId: 42161, address: USDC }]} />)
  await waitFor(() => expect(button()).toHaveProperty('disabled', false))
  expect(screen.getByText('93.93')).toBeTruthy()
  expect(screen.getByText('Transak')).toBeTruthy()
})

it('never falls back to a token that is not allowed', async () => {
  render(<OnrampForm {...props} tokens={[{ chainId: 8453, address: USDC }]} />)
  await screen.findByText('Not available in this country.')
  await new Promise((resolve) => setTimeout(resolve, 600))
  expect(client.getOnrampQuotes).not.toHaveBeenCalled()
  expect(button()).toHaveProperty('disabled', true)
})

it('understands a decimal comma', async () => {
  render(<OnrampForm {...props} />)
  fireEvent.change(screen.getByLabelText('Amount'), {
    target: { value: '100,50' },
  })
  await waitFor(() =>
    expect(client.getOnrampQuotes).toHaveBeenLastCalledWith(
      expect.objectContaining({ fiatAmount: 100.5 }),
    ),
  )
})

it('waits for an address before asking for a quote', async () => {
  render(<OnrampForm {...props} walletAddress={undefined} />)
  await screen.findByText('USDC')
  await new Promise((resolve) => setTimeout(resolve, 600))
  expect(client.getOnrampQuotes).not.toHaveBeenCalled()
})

it('opens the provider and keeps asking for the status', async () => {
  vi.mocked(client.openOnramp).mockResolvedValue({
    id: 'session',
    url: 'https://provider.test/pay',
  })
  render(<OnrampForm {...props} />)
  await waitFor(() => expect(button()).toHaveProperty('disabled', false))
  button().click()
  await screen.findByText('Finish your purchase in the other tab.')
  expect(client.openOnramp).toHaveBeenCalledWith(
    expect.objectContaining({ provider: 'TRANSAK' }),
  )
})

it('names the network in both address modes', async () => {
  const { unmount } = render(<OnrampForm {...props} />)
  await screen.findByText('Arbitrum')
  unmount()
  render(<OnrampForm {...props} walletAddress={undefined} />)
  await screen.findByText('Arbitrum')
})

it('cannot buy with a quote from a previous configuration', async () => {
  const { rerender } = render(<OnrampForm {...props} />)
  await waitFor(() => expect(button()).toHaveProperty('disabled', false))
  // The options for the new configuration never arrive.
  vi.mocked(client.getOnrampOptions).mockReturnValue(new Promise(() => {}))
  rerender(<OnrampForm {...props} environment="production" />)
  await waitFor(() => expect(button()).toHaveProperty('disabled', true))
  expect(screen.queryByText('93.93')).toBeNull()
  button().click()
  expect(client.openOnramp).not.toHaveBeenCalled()
})

it('lets the user start over while waiting, and quotes again', async () => {
  vi.mocked(client.openOnramp).mockResolvedValue({
    id: 'session',
    url: 'https://provider.test/pay',
  })
  render(<OnrampForm {...props} />)
  await waitFor(() => expect(button()).toHaveProperty('disabled', false))
  const quotes = vi.mocked(client.getOnrampQuotes).mock.calls.length
  button().click()
  await screen.findByText('Finish your purchase in the other tab.')
  screen.getByRole('button', { name: 'Start over' }).click()
  await waitFor(() => expect(button()).toHaveProperty('disabled', false))
  expect(vi.mocked(client.getOnrampQuotes).mock.calls.length).toBe(quotes + 1)
})

const purchase = (): Purchase => ({
  ...props,
  environment: 'sandbox',
  sessionId: 'session',
  quote: quote('TRANSAK', '93.93'),
  token: {
    code: 'USDC_ARBITRUM',
    symbol: 'USDC',
    name: 'USD Coin',
    logoUrl: null,
    chainId: 42161,
    chainName: 'Arbitrum',
    address: USDC.toLowerCase(),
  },
  options: {
    country: 'US',
    countries: [],
    fiatCurrencies: [],
    defaultFiatCurrency: null,
    paymentMethods: [
      {
        code: 'CREDIT_DEBIT_CARD',
        name: 'Card',
        type: 'CARD',
        logoUrls: { light: null, dark: null },
      },
      {
        code: 'APPLE_PAY',
        name: 'Apple Pay',
        type: 'MOBILE_WALLET',
        logoUrls: { light: null, dark: null },
      },
    ],
    providers: [],
    tokens: [],
  },
})

const transaction = {
  provider: 'TRANSAK',
  paymentMethod: 'APPLE_PAY',
  fiatCurrency: 'USD',
  fiatAmount: 120,
  token: 'USDC_ARBITRUM',
  tokenAmount: '110.5',
  fees: { total: 9.5, provider: 8.5, network: null, partner: 1 },
  transactionHash:
    '0xabc0000000000000000000000000000000000000000000000000000000000def',
  detailedStatus: 'SETTLED',
  createdAt: '2026-12-28T10:00:00Z',
  updatedAt: '2026-12-28T10:05:00Z',
}

it('looks the status up one at a time, stops when it is complete, and shows what settled', async () => {
  vi.useFakeTimers()
  try {
    vi.mocked(client.getOnrampStatus).mockResolvedValue({
      status: 'completed',
      transaction,
    })
    render(
      <PurchaseStatus
        purchase={purchase()}
        initialStatus="pending"
        onBack={() => {}}
      />,
    )
    expect(screen.getByText('≈ 93.93 USDC')).toBeTruthy()
    await act(() => vi.advanceTimersByTimeAsync(5_000))
    expect(client.getOnrampStatus).toHaveBeenCalledTimes(1)
    // What the provider reported, not what was quoted.
    expect(screen.getByText('110.5 USDC')).toBeTruthy()
    expect(screen.getByText('for $120.00')).toBeTruthy()
    expect(screen.getByText('Apple Pay')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Buy more' })).toBeTruthy()
    await act(() => vi.advanceTimersByTimeAsync(15_000))
    expect(client.getOnrampStatus).toHaveBeenCalledTimes(1)
  } finally {
    vi.useRealTimers()
  }
})

it('keeps looking after a failed purchase, which can still complete', async () => {
  vi.useFakeTimers()
  try {
    vi.mocked(client.getOnrampStatus)
      .mockResolvedValueOnce({ status: 'failed', transaction: null })
      .mockResolvedValueOnce({ status: 'completed', transaction })
    render(
      <PurchaseStatus
        purchase={purchase()}
        initialStatus="waiting"
        onBack={() => {}}
      />,
    )
    await act(() => vi.advanceTimersByTimeAsync(5_000))
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
    await act(() => vi.advanceTimersByTimeAsync(5_000))
    expect(screen.getByRole('button', { name: 'Buy more' })).toBeTruthy()
  } finally {
    vi.useRealTimers()
  }
})

it('tells the user when the status cannot be reached, and keeps trying', async () => {
  vi.useFakeTimers()
  try {
    vi.mocked(client.getOnrampStatus).mockRejectedValue(new Error('down'))
    render(
      <PurchaseStatus
        purchase={purchase()}
        initialStatus="waiting"
        onBack={() => {}}
      />,
    )
    await act(() => vi.advanceTimersByTimeAsync(10_000))
    expect(screen.queryByText(/cannot reach the status/)).toBeNull()
    await act(() => vi.advanceTimersByTimeAsync(5_000))
    expect(screen.getByText(/cannot reach the status/)).toBeTruthy()
    expect(client.getOnrampStatus).toHaveBeenCalledTimes(3)
  } finally {
    vi.useRealTimers()
  }
})
