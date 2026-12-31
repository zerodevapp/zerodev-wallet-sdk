import {
  type OnrampEnvironment,
  type OnrampErrorReason,
  type OnrampErrorResponse,
  type OnrampOptions,
  OnrampOptionsSchema,
  type OnrampQuote,
  type OnrampQuoteRequest,
  OnrampQuotesSchema,
  type OnrampSession,
  type OnrampSessionRequest,
  OnrampSessionSchema,
  type OnrampSessionStatus,
  OnrampSessionStatusSchema,
} from '@zerodev/data-api-contract'
import type { ZodType } from 'zod'

export type OnrampConfig = {
  /** Origin of the Data API, for example http://localhost:4004 */
  baseUrl: string
  projectId: string
  /** `sandbox` moves no real money. Defaults to `production`. */
  environment?: OnrampEnvironment | undefined
}

type Call<T = unknown> = OnrampConfig & {
  signal?: AbortSignal | undefined
} & T

export type GetOnrampOptionsParameters = Call<{
  /** ISO code such as US. Omit to use the country of the user's IP. */
  country?: string | undefined
}>
export type GetOnrampQuotesParameters = Call<
  Omit<OnrampQuoteRequest, 'environment'>
>
export type CreateOnrampSessionParameters = Call<
  Omit<OnrampSessionRequest, 'environment'>
>
export type GetOnrampStatusParameters = Call<{ sessionId: string }>

/** `message` can be shown to the user. `reason` is for code. */
export class OnrampError extends Error {
  override name = 'OnrampError'
  constructor(
    message: string,
    /** HTTP status, or undefined when no answer arrived. */
    readonly status?: number,
    readonly reason?: OnrampErrorReason,
  ) {
    super(message)
  }
}

/** What can be bought in a country, and how it can be paid for. */
export function getOnrampOptions({
  country,
  ...call
}: GetOnrampOptionsParameters): Promise<OnrampOptions> {
  return request(
    call,
    'options',
    { query: country ? { country } : {} },
    OnrampOptionsSchema,
  )
}

/** Every provider's offer, best first. Rejects when there is none, so it is never empty. */
export async function getOnrampQuotes({
  baseUrl,
  projectId,
  environment,
  signal,
  country,
  fiatCurrency,
  fiatAmount,
  paymentMethod,
  token,
  walletAddress,
}: GetOnrampQuotesParameters): Promise<OnrampQuote[]> {
  // Only the declared fields: the API refuses unknown keys, such as a `provider`
  // left over from session parameters.
  const body = {
    country,
    fiatCurrency,
    fiatAmount,
    ...(paymentMethod !== undefined && { paymentMethod }),
    token,
    walletAddress,
  }
  const { quotes } = await request(
    { baseUrl, projectId, environment, signal },
    'quotes',
    { body },
    OnrampQuotesSchema,
  )
  if (quotes.length === 0) {
    throw new OnrampError(
      'Nobody sells this right now. Please try again later.',
      200,
      'no_quotes',
    )
  }
  return quotes
}

/** Creates the purchase. Send the user to `url`, and poll the status with `id`. */
export function createOnrampSession({
  baseUrl,
  projectId,
  environment,
  signal,
  country,
  fiatCurrency,
  fiatAmount,
  paymentMethod,
  token,
  walletAddress,
  provider,
}: CreateOnrampSessionParameters): Promise<OnrampSession> {
  const body = {
    country,
    fiatCurrency,
    fiatAmount,
    paymentMethod,
    token,
    walletAddress,
    provider,
  }
  return request(
    { baseUrl, projectId, environment, signal },
    'sessions',
    { body },
    OnrampSessionSchema,
  )
}

/**
 * Creates the purchase and opens the provider in a new tab. Call it directly from a click,
 * without awaiting anything first, or browsers block the tab.
 */
export async function openOnramp(
  parameters: CreateOnrampSessionParameters,
): Promise<OnrampSession> {
  const tab = window.open('about:blank', '_blank')
  if (!tab) {
    throw new OnrampError('Please allow pop-ups for this site and try again.')
  }
  tab.opener = null // the provider must not be able to control this tab
  try {
    const session = await createOnrampSession(parameters)
    tab.location.href = session.url
    return session
  } catch (error) {
    tab.close()
    throw error
  }
}

/**
 * `status` is `waiting` until the user pays at the provider, which also covers a user who gave
 * up. `failed` can still become `completed` when the user tries another card.
 */
export function getOnrampStatus({
  sessionId,
  ...call
}: GetOnrampStatusParameters): Promise<OnrampSessionStatus> {
  return request(
    call,
    `sessions/${encodeURIComponent(sessionId)}`,
    { query: {} },
    OnrampSessionStatusSchema,
  )
}

const UNEXPECTED = 'Something went wrong. Please try again.'

async function request<T>(
  { baseUrl, projectId, environment = 'production', signal }: Call,
  path: string,
  input: { query: Record<string, string> } | { body: object },
  /** The shape of a successful answer. Anything else is an error, never shown to the user as data. */
  schema: ZodType<T>,
): Promise<T> {
  const url = new URL(`/v1/onramp/${path}`, baseUrl)
  const init: RequestInit = {
    headers: { 'x-project-id': projectId },
    signal: signal ?? null,
  }
  if ('body' in input) {
    init.method = 'POST'
    init.headers = { ...init.headers, 'content-type': 'application/json' }
    init.body = JSON.stringify({ ...input.body, environment })
  } else {
    url.search = new URLSearchParams({
      ...input.query,
      environment,
    }).toString()
  }

  let response: Response
  try {
    response = await fetch(url, init)
  } catch (error) {
    if (signal?.aborted) throw error
    throw new OnrampError(UNEXPECTED)
  }
  const json: unknown = await response.json().catch((error: unknown) => {
    // A cancellation while the body is still arriving is still a cancellation.
    if (signal?.aborted) throw error
    return undefined
  })
  if (response.ok) {
    const parsed = schema.safeParse(json)
    if (parsed.success) return parsed.data
    throw new OnrampError(UNEXPECTED, response.status)
  }
  const error = json as Partial<OnrampErrorResponse> | undefined
  // Only messages that carry a status below 500 or a reason are written for users.
  const written = error?.error && (error.reason || response.status < 500)
  throw new OnrampError(
    written && error?.error ? error.error : UNEXPECTED,
    response.status,
    error?.reason,
  )
}
