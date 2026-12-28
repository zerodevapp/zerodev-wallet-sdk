/** Data and a fetch mock shared by the stories. Not built, not published. */
import type { OnrampOptions, OnrampQuote } from '@zerodev/data-api-contract'

const logoUrls = { light: null, dark: null }
export const options: OnrampOptions = {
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
export const quote: OnrampQuote = {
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

type Answer = Response | ((body: unknown) => Response)

/** Answers the form's requests, so the stories need no server. An answer may read the request body. */
export function mockApi(answers: Record<string, Answer>) {
  return () => {
    const original = window.fetch
    window.fetch = async (input, init) => {
      const { pathname } = new URL(
        input instanceof Request ? input.url : input,
        window.location.href,
      )
      const answer = answers[pathname]
      if (!answer) return original(input, init)
      if (answer instanceof Response) return answer.clone()
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {}
      return answer(body)
    }
    return () => {
      window.fetch = original
    }
  }
}

export const OPTIONS = '/v1/onramp/options'
export const QUOTES = '/v1/onramp/quotes'
export const SESSION_ID = '0f3b2c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e'
export const SESSIONS = '/v1/onramp/sessions'
export const STATUS = `${SESSIONS}/${SESSION_ID}`
/** A purchase that stays unpaid, so the story never leaves the mock. */
export const session = Response.json({
  id: SESSION_ID,
  url: 'https://provider.example/pay',
})
export const waiting = Response.json({ status: 'waiting', transaction: null })
