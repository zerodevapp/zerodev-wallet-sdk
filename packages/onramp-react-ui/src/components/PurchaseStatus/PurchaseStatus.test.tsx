import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import * as client from '../../client'
import { type Purchase, PurchaseStatus } from './index'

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

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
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

it('measures the half hour in time, not in lookups', async () => {
  vi.useFakeTimers()
  try {
    // Every lookup takes five seconds, so there are half as many of them.
    vi.mocked(client.getOnrampStatus).mockImplementation(
      () =>
        new Promise((resolve) =>
          setTimeout(
            () => resolve({ status: 'waiting', transaction: null }),
            5_000,
          ),
        ),
    )
    render(<PurchaseStatus purchase={purchase()} onBack={() => {}} />)
    await act(() => vi.advanceTimersByTimeAsync(30 * 60_000 + 10_000))
    expect(
      screen.getByText(/We stopped checking after 30 minutes/),
    ).toBeTruthy()
    const calls = vi.mocked(client.getOnrampStatus).mock.calls.length
    expect(calls).toBeLessThanOrEqual(181)
    await act(() => vi.advanceTimersByTimeAsync(60_000))
    expect(client.getOnrampStatus).toHaveBeenCalledTimes(calls)
  } finally {
    vi.useRealTimers()
  }
})

it('starts over for another session, even without being unmounted', async () => {
  vi.useFakeTimers()
  try {
    vi.mocked(client.getOnrampStatus)
      .mockResolvedValueOnce({ status: 'failed', transaction: null })
      .mockResolvedValue({ status: 'waiting', transaction: null })
    const { rerender } = render(
      <PurchaseStatus purchase={purchase()} onBack={() => {}} />,
    )
    await act(() => vi.advanceTimersByTimeAsync(5_000))
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
    rerender(
      <PurchaseStatus
        purchase={{ ...purchase(), sessionId: 'another' }}
        onBack={() => {}}
      />,
    )
    // Back to the start, and the next lookup is for the new session.
    expect(
      screen.getByText('Finish your purchase in the other tab.'),
    ).toBeTruthy()
    await act(() => vi.advanceTimersByTimeAsync(5_000))
    expect(client.getOnrampStatus).toHaveBeenLastCalledWith(
      expect.objectContaining({ sessionId: 'another' }),
    )
  } finally {
    vi.useRealTimers()
  }
})

it('says so when the purchase is a test', () => {
  render(<PurchaseStatus purchase={purchase()} onBack={() => {}} />)
  expect(screen.getByText(/Test mode: no real money moves/)).toBeTruthy()
})

it('stops looking after half an hour and says so', async () => {
  vi.useFakeTimers()
  try {
    vi.mocked(client.getOnrampStatus).mockResolvedValue({
      status: 'waiting',
      transaction: null,
    })
    render(<PurchaseStatus purchase={purchase()} onBack={() => {}} />)
    await act(() => vi.advanceTimersByTimeAsync(30 * 60_000))
    expect(client.getOnrampStatus).toHaveBeenCalledTimes(360)
    expect(
      screen.getByText(/We stopped checking after 30 minutes/),
    ).toBeTruthy()
    await act(() => vi.advanceTimersByTimeAsync(60_000))
    expect(client.getOnrampStatus).toHaveBeenCalledTimes(360)
    expect(screen.getByRole('button', { name: 'Start over' })).toBeTruthy()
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
