import { afterEach, expect, it, vi } from 'vitest'
import {
  createOnrampSession,
  getOnrampOptions,
  getOnrampQuotes,
  OnrampError,
  openOnramp,
} from './client'

const config = { baseUrl: 'http://api.test', projectId: 'project' }
const purchase = {
  country: 'US',
  fiatCurrency: 'USD',
  fiatAmount: 100,
  paymentMethod: 'CREDIT_DEBIT_CARD',
  token: 'USDC_ARBITRUM',
  walletAddress: '0x0f7825ca1fb359e3914b6ce61f370e776c8ca87b',
  provider: 'TRANSAK',
}

function answer(body: BodyInit, status = 200) {
  const fetch = vi.fn(async (_url: URL, _init: RequestInit) => {
    return new Response(body, { status })
  })
  vi.stubGlobal('fetch', fetch)
  return fetch
}

afterEach(() => vi.unstubAllGlobals())

it('sends the project id and defaults to production', async () => {
  const fetch = answer('{}')
  await getOnrampOptions({ ...config, country: 'US' })
  const [url, init] = fetch.mock.calls[0] ?? []
  expect(String(url)).toBe(
    'http://api.test/v1/onramp/options?country=US&environment=production',
  )
  expect(init?.headers).toEqual({ 'x-project-id': 'project' })
})

it('posts only the purchase and the environment', async () => {
  const fetch = answer('{"id":"1","url":"https://provider.test"}')
  await createOnrampSession({ ...config, environment: 'sandbox', ...purchase })
  const [url, init] = fetch.mock.calls[0] ?? []
  expect(String(url)).toBe('http://api.test/v1/onramp/sessions')
  expect(JSON.parse(String(init?.body))).toEqual({
    ...purchase,
    environment: 'sandbox',
  })
})

it('returns the list of quotes', async () => {
  const { provider: _, ...request } = purchase
  answer('{"quotes":[{"provider":"TRANSAK"}]}')
  expect(await getOnrampQuotes({ ...config, ...request })).toEqual([
    { provider: 'TRANSAK' },
  ])
})

it.each([
  ['{"error":"Too low","reason":"amount_too_low"}', 400, 'Too low'],
  ['{"error":"Down","reason":"provider_unavailable"}', 502, 'Down'],
  [
    '{"error":"Internal Server Error"}',
    500,
    'Something went wrong. Please try again.',
  ],
  ['<html>', 503, 'Something went wrong. Please try again.'],
])('turns %s into a message for the user', async (body, status, message) => {
  answer(body, status)
  const error = await getOnrampOptions(config).catch((e: unknown) => e)
  expect(error).toBeInstanceOf(OnrampError)
  expect(error).toMatchObject({ message, status })
})

function newTab() {
  const tab = { opener: {}, location: { href: '' }, close: vi.fn() }
  vi.stubGlobal('window', { open: () => tab })
  return tab
}

it('opens the provider in a tab that cannot control ours', async () => {
  const tab = newTab()
  answer('{"id":"1","url":"https://provider.test"}')
  expect(await openOnramp({ ...config, ...purchase })).toMatchObject({
    id: '1',
  })
  expect(tab.location.href).toBe('https://provider.test')
  expect(tab.opener).toBeNull()
})

it('closes the tab when the purchase cannot be created', async () => {
  const tab = newTab()
  answer('{"error":"Too low","reason":"amount_too_low"}', 400)
  await expect(openOnramp({ ...config, ...purchase })).rejects.toThrow(
    'Too low',
  )
  expect(tab.close).toHaveBeenCalled()
})

it('creates no purchase when the browser blocks the tab', async () => {
  vi.stubGlobal('window', { open: () => null })
  const fetch = answer('{}')
  await expect(openOnramp({ ...config, ...purchase })).rejects.toThrow(
    'allow pop-ups',
  )
  expect(fetch).not.toHaveBeenCalled()
})
