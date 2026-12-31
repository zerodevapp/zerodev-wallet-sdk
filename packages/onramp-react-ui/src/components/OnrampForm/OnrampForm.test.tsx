import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as client from '../../client'
import { OnrampForm } from './index'

vi.mock('../../client')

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

it('waits for a whole address before asking for a quote', async () => {
  render(<OnrampForm {...props} walletAddress={undefined} />)
  await screen.findByText('USDC')
  const address = screen.getByLabelText('Wallet address')
  fireEvent.change(address, { target: { value: '0x0f7825ca1fb359e3' } })
  await new Promise((resolve) => setTimeout(resolve, 600))
  expect(client.getOnrampQuotes).not.toHaveBeenCalled()
  expect(screen.queryByRole('status')).toBeNull()
  fireEvent.change(address, { target: { value: props.walletAddress } })
  await waitFor(() => expect(client.getOnrampQuotes).toHaveBeenCalledTimes(1))
})

it('takes a quote whose amount the provider rounded, but not a stale one', async () => {
  // Meld echoes the amount rounded to the currency: 20.123456 comes back as 20.12.
  vi.mocked(client.getOnrampQuotes).mockImplementation(
    async ({ fiatAmount }) => [
      {
        ...quote('TRANSAK', '18.9'),
        fiatAmount: Math.round(fiatAmount * 100) / 100,
      },
    ],
  )
  render(<OnrampForm {...props} />)
  await waitFor(() => expect(button()).toHaveProperty('disabled', false))
  fireEvent.change(screen.getByLabelText('Amount'), {
    target: { value: '20.123456' },
  })
  await screen.findByText('18.9')
  expect(button()).toHaveProperty('disabled', false)
  // The next quote never arrives: the old one must not be sold.
  vi.mocked(client.getOnrampQuotes).mockReturnValue(new Promise(() => {}))
  fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '30' } })
  await waitFor(() => expect(button()).toHaveProperty('disabled', true))
  expect(screen.queryByText('18.9')).toBeNull()
})

it('never sells an offer for something else than the selection', async () => {
  // A quote for USDC on Base, when USDC on Arbitrum was asked for.
  vi.mocked(client.getOnrampQuotes).mockResolvedValue([
    { ...quote('TRANSAK', '93.93'), token: 'USDC_BASE' },
  ])
  render(<OnrampForm {...props} />)
  await screen.findByText(
    'The offer did not match your request. Please try again.',
  )
  expect(button()).toHaveProperty('disabled', true)
  expect(screen.queryByText('93.93')).toBeNull()
  button().click()
  expect(client.openOnramp).not.toHaveBeenCalled()
})

it('buys the selection, not whatever the quote names', async () => {
  vi.mocked(client.openOnramp).mockResolvedValue({
    id: 'session',
    url: 'https://provider.test/pay',
  })
  render(<OnrampForm {...props} />)
  await waitFor(() => expect(button()).toHaveProperty('disabled', false))
  button().click()
  await screen.findByText('Finish your purchase in the other tab.')
  expect(client.openOnramp).toHaveBeenCalledWith(
    expect.objectContaining({
      token: 'USDC_ARBITRUM',
      fiatCurrency: 'USD',
      paymentMethod: 'CREDIT_DEBIT_CARD',
    }),
  )
})

it('offers to try again when the options cannot be loaded', async () => {
  const options = vi.mocked(client.getOnrampOptions).getMockImplementation()
  vi.mocked(client.getOnrampOptions).mockRejectedValueOnce(
    new Error('Something went wrong. Please try again.'),
  )
  render(<OnrampForm {...props} />)
  await screen.findByText('Something went wrong. Please try again.')
  const retry = screen.getByRole('button', { name: 'Try again' })
  vi.mocked(client.getOnrampOptions).mockImplementation(
    options ?? (() => Promise.reject()),
  )
  retry.click()
  await screen.findByText('USDC')
  await waitFor(() => expect(button()).toHaveProperty('disabled', false))
})

it('says so when the purchase is a test', async () => {
  render(<OnrampForm {...props} environment="sandbox" />)
  await screen.findByText(/Test mode: no real money moves/)
})

it('reads only plain decimal amounts', async () => {
  render(<OnrampForm {...props} />)
  await waitFor(() => expect(button()).toHaveProperty('disabled', false))
  const calls = vi.mocked(client.getOnrampQuotes).mock.calls.length
  fireEvent.change(screen.getByLabelText('Amount'), {
    target: { value: '0x10' },
  })
  await waitFor(() => expect(button()).toHaveProperty('disabled', true))
  await new Promise((resolve) => setTimeout(resolve, 600))
  expect(vi.mocked(client.getOnrampQuotes).mock.calls.length).toBe(calls)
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
