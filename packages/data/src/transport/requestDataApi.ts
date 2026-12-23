import type { GetTransactionHistoryHeaders } from '@zerodev/data-api-contract'
import {
  buildDataApiPayload,
  type DataApiEnvironment,
} from '@zerodev/data-api-stamp'
import type { ApiKeyStamper } from '@zerodev/wallet-core'
import {
  DataApiError,
  DataApiNetworkError,
  InvalidDataApiBaseUrlError,
  parseRetryAfter,
} from '../errors.js'

/** The hosted Data API, used when no `baseUrl` is given. */
export const DEFAULT_DATA_API_URL = 'https://data-api.zerodev.app'

export type DataApiGetParameters = {
  baseUrl: string
  environment: DataApiEnvironment
  path: string
  projectId: string
  query: Record<string, string>
  signal?: AbortSignal
  stamper: Pick<ApiKeyStamper, 'stamp'>
  walletAddress: string
}

function normalizeBaseUrl(baseUrl: string): string {
  let url: URL
  try {
    url = new URL(baseUrl)
  } catch {
    throw new InvalidDataApiBaseUrlError(baseUrl)
  }

  if (
    (url.protocol !== 'http:' && url.protocol !== 'https:') ||
    url.username !== '' ||
    url.password !== '' ||
    url.search !== '' ||
    url.hash !== '' ||
    (url.pathname !== '' && url.pathname !== '/')
  ) {
    throw new InvalidDataApiBaseUrlError(baseUrl)
  }

  return url.origin
}

async function parseResponseBody(response: Response): Promise<unknown> {
  const text = await response.text()
  if (text === '') return undefined

  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

export async function requestDataApiGet(
  parameters: DataApiGetParameters,
): Promise<unknown> {
  const baseUrl = normalizeBaseUrl(parameters.baseUrl)
  const query = new URLSearchParams(parameters.query).toString()
  const requestTarget =
    query === '' ? parameters.path : `${parameters.path}?${query}`

  const ts = Date.now()
  const payload = buildDataApiPayload({
    method: 'GET',
    requestTarget,
    projectId: parameters.projectId,
    environment: parameters.environment,
    ts,
    walletAddress: parameters.walletAddress,
  })
  const url = new URL(requestTarget, baseUrl)
  const stamp = await parameters.stamper.stamp(payload)

  // The stamp header is set separately because the stamper owns its name.
  const contractHeaders = {
    'x-project-id': parameters.projectId,
    'x-timestamp': String(ts),
    'x-wallet-address': parameters.walletAddress,
    ...(parameters.environment === 'testnet'
      ? { 'x-env': 'testnet' as const }
      : {}),
  } satisfies GetTransactionHistoryHeaders
  const headers = new Headers({
    ...contractHeaders,
    accept: 'application/json',
  })
  headers.set(stamp.stampHeaderName, stamp.stampHeaderValue)

  let response: Response
  let body: unknown
  try {
    response = await fetch(url, {
      method: 'GET',
      headers,
      ...(parameters.signal === undefined ? {} : { signal: parameters.signal }),
    })
    body = await parseResponseBody(response)
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw error
    throw new DataApiNetworkError(error)
  }

  if (!response.ok) {
    const retryAfterMs = parseRetryAfter(response.headers.get('retry-after'))
    throw new DataApiError({
      status: response.status,
      body,
      url: url.toString(),
      ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
    })
  }

  return body
}
