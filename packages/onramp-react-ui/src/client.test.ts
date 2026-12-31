import { afterEach, expect, it, vi } from 'vitest'
import {
  createOnrampSession,
  getOnrampOptions,
  getOnrampQuotes,
  getOnrampStatus,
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

const SESSION_ID = '0f3b2c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e'
const session = `{"id":"${SESSION_ID}","url":"https://provider.test"}`
/** The smallest answer that satisfies the contract. */
const options =
  '{"country":"US","countries":[],"fiatCurrencies":[],"defaultFiatCurrency":null,"paymentMethods":[],"tokens":[],"providers":[]}'
const quote = {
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

function answer(body: BodyInit, status = 200) {
  const fetch = vi.fn(async (_url: URL, _init: RequestInit) => {
    return new Response(body, { status })
  })
  vi.stubGlobal('fetch', fetch)
  return fetch
}

afterEach(() => vi.unstubAllGlobals())

it('sends the project id and defaults to production', async () => {
  const fetch = answer(options)
  await getOnrampOptions({ ...config, country: 'US' })
  const [url, init] = fetch.mock.calls[0] ?? []
  expect(String(url)).toBe(
    'http://api.test/v1/onramp/options?country=US&environment=production',
  )
  expect(init?.headers).toEqual({ 'x-project-id': 'project' })
})

it('posts only the purchase and the environment', async () => {
  const fetch = answer(session)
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
  answer(JSON.stringify({ quotes: [quote] }))
  expect(await getOnrampQuotes({ ...config, ...request })).toEqual([quote])
})

it('asks for quotes with the quote fields only, even from session parameters', async () => {
  const fetch = answer(JSON.stringify({ quotes: [quote] }))
  await getOnrampQuotes({ ...config, ...purchase })
  const body = JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))
  expect(body).not.toHaveProperty('provider')
})

it('treats an empty list of quotes as no quotes', async () => {
  answer('{"quotes":[]}')
  const error = await getOnrampQuotes({ ...config, ...purchase }).catch(
    (e: unknown) => e,
  )
  expect(error).toBeInstanceOf(OnrampError)
  expect(error).toMatchObject({ reason: 'no_quotes' })
})

it('rejects a successful answer that does not match the contract', async () => {
  answer('{"quotes":"many"}')
  const error = await getOnrampQuotes({ ...config, ...purchase }).catch(
    (e: unknown) => e,
  )
  expect(error).toBeInstanceOf(OnrampError)
  expect(error).toMatchObject({ status: 200, reason: undefined })
})

it('keeps a cancellation that arrives while the body is read', async () => {
  const abort = new AbortController()
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => {
        abort.abort()
        throw new DOMException('Aborted', 'AbortError')
      },
    })),
  )
  const error = await getOnrampOptions({
    ...config,
    signal: abort.signal,
  }).catch((e: unknown) => e)
  expect(error).toBeInstanceOf(DOMException)
  expect(error).toMatchObject({ name: 'AbortError' })
})

it('asks for one session by its id', async () => {
  const fetch = answer('{"status":"waiting","transaction":null}')
  const session = await getOnrampStatus({
    ...config,
    environment: 'sandbox',
    sessionId: 'a1b2/c3',
  })
  const [url, init] = fetch.mock.calls[0] ?? []
  // The id goes into the path, escaped, so an odd id cannot reach another route.
  expect(String(url)).toBe(
    'http://api.test/v1/onramp/sessions/a1b2%2Fc3?environment=sandbox',
  )
  expect(init?.method).toBeUndefined()
  expect(session).toEqual({ status: 'waiting', transaction: null })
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
  answer(session)
  expect(await openOnramp({ ...config, ...purchase })).toMatchObject({
    id: SESSION_ID,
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

it('closes the tab instead of sending it to a link the API did not promise', async () => {
  const tab = newTab()
  answer('{"id":"not-a-uuid","url":"javascript:alert(1)"}')
  await expect(openOnramp({ ...config, ...purchase })).rejects.toBeInstanceOf(
    OnrampError,
  )
  expect(tab.location.href).toBe('')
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
