import { isAddress } from 'viem'

// Hard-coded so that this demo can never take real money.
const MELD_URL = 'https://api-sb.meld.io'
// Meld sells different tokens per country, so the token list and the checkout
// have to agree on one. The buyer can still change it in the checkout.
const COUNTRY = 'US'

export type MeldToken = {
  currencyCode: string
  chainId: string | null
  contractAddress: string | null
}

function meld(path: string, body?: object): Promise<Response> {
  return fetch(`${MELD_URL}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: `BASIC ${process.env.MELD_SECRET_KEY}`,
      'Content-Type': 'application/json',
      'Meld-Version': '2026-02-03',
    },
    body: body && JSON.stringify(body),
  })
}

function missingKeys(): Response | null {
  const missing = ['MELD_PUBLIC_KEY', 'MELD_SECRET_KEY'].filter(
    (name) => !process.env[name],
  )
  return missing.length > 0
    ? fail(500, `Set ${missing.join(' and ')} in .env.local`)
    : null
}

async function meldFailure(response: Response): Promise<Response> {
  console.error('Meld request failed', response.status, await response.text())
  return fail(502, 'Meld is not available')
}

function fail(status: number, error: string): Response {
  return Response.json({ error }, { status })
}

/** The tokens Meld sells. Native tokens have the zero address, as in SRA. */
export async function GET(): Promise<Response> {
  const notConfigured = missingKeys()
  if (notConfigured) return notConfigured

  const response = await meld(
    `/service-providers/properties/crypto-currencies?accountFilter=true&countries=${COUNTRY}`,
  )
  if (!response.ok) return meldFailure(response)
  const tokens: MeldToken[] = await response.json()
  return Response.json(tokens)
}

/** Creates a checkout link that pays out to the given address. */
export async function POST(request: Request): Promise<Response> {
  const notConfigured = missingKeys()
  if (notConfigured) return notConfigured

  const { walletAddress, currencyCode } = await request.json()
  if (typeof walletAddress !== 'string' || !isAddress(walletAddress)) {
    return fail(400, 'Invalid wallet address')
  }
  // Meld creates a link for any token code, even one that does not exist.
  if (typeof currencyCode !== 'string' || currencyCode === '') {
    return fail(400, 'Invalid token')
  }

  const response = await meld('/crypto/session/widget/url', {
    publicKey: process.env.MELD_PUBLIC_KEY,
    sessionType: 'BUY',
    prefill: {
      countryCode: COUNTRY,
      sourceCurrencyCode: 'USD',
      sourceAmount: 100,
      destinationCurrencyCode: currencyCode,
      walletAddress,
    },
    locked: ['walletAddress', 'destinationCurrencyCode'],
    redirectUrl: new URL('/meld-return', request.url).href,
  })
  if (!response.ok) return meldFailure(response)
  const { widgetUrl } = await response.json()
  return Response.json({ widgetUrl })
}
