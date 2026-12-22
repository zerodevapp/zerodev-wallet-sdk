import type {
  OnrampEnvironment,
  OnrampErrorReason,
  OnrampErrorResponse,
  OnrampOptions,
  OnrampQuote,
  OnrampQuoteRequest,
  OnrampSession,
  OnrampSessionRequest,
  OnrampSessionStatus,
} from '@zerodev/data-api-contract'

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
  return request(call, 'options', { query: country ? { country } : {} })
}

/** Every provider's offer, best first. Rejects when there is none, so it is never empty. */
export async function getOnrampQuotes({
  baseUrl,
  projectId,
  environment,
  signal,
  ...body
}: GetOnrampQuotesParameters): Promise<OnrampQuote[]> {
  const { quotes } = await request<{ quotes: OnrampQuote[] }>(
    { baseUrl, projectId, environment, signal },
    'quotes',
    { body },
  )
  return quotes
}

/** Creates the purchase. Send the user to `url`, and poll the status with `id`. */
export function createOnrampSession({
  baseUrl,
  projectId,
  environment,
  signal,
  ...body
}: CreateOnrampSessionParameters): Promise<OnrampSession> {
  return request({ baseUrl, projectId, environment, signal }, 'sessions', {
    body,
  })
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
  return request(call, `sessions/${encodeURIComponent(sessionId)}`, {
    query: {},
  })
}

async function request<T>(
  { baseUrl, projectId, environment = 'production', signal }: Call,
  path: string,
  input: { query: Record<string, string> } | { body: object },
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
    throw new OnrampError('Something went wrong. Please try again.')
  }
  const json = await response.json().catch(() => undefined)
  if (response.ok && json !== undefined) return json as T
  const error = json as Partial<OnrampErrorResponse> | undefined
  // Only messages that carry a status below 500 or a reason are written for users.
  const written = error?.error && (error.reason || response.status < 500)
  throw new OnrampError(
    written && error?.error
      ? error.error
      : 'Something went wrong. Please try again.',
    response.status,
    error?.reason,
  )
}
