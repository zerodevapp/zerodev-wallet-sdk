/**
 * The slice of Solana JSON-RPC the kit's hooks need, over `fetch`. Small on
 * purpose: a balance is one request, and a host that wants a full client
 * builds one from the same URL (`createSolanaRpc(url)` from `@solana/kit`,
 * or web3.js's `Connection`), so the kit takes no client library on.
 */

/** A JSON-RPC error the node answered with, or a transport failure. */
export class SolanaRpcError extends Error {
  override readonly name = 'SolanaRpcError'
  readonly method: string
  /** The JSON-RPC error code, when the node answered with one. */
  readonly code: number | undefined

  constructor(method: string, message: string, code?: number) {
    super(`${method}: ${message}`)
    this.method = method
    this.code = code
  }
}

let nextId = 1

/** What an HTTP status short of an answer means for a public endpoint. */
function httpRefusal(status: number): string {
  switch (status) {
    case 403:
      return 'HTTP 403: this endpoint refuses app traffic; set your own rpcUrl on the network'
    case 410:
      return 'HTTP 410: this endpoint no longer serves the method'
    case 429:
      return 'HTTP 429: rate limited; set your own rpcUrl on the network'
    default:
      return `HTTP ${status}`
  }
}

/**
 * Reads go at `confirmed`: a transfer shows once the cluster has voted on
 * it, seconds before `finalized`, which is what wallets show too. The
 * node's default is `finalized`.
 */
export const READ_COMMITMENT = 'confirmed'

type RpcEnvelope<T> = {
  result?: T
  error?: { code?: number; message?: string }
}

/** One JSON-RPC request to `url`; resolves to the parsed envelope and the
 * response text, for a caller that must read a number the JSON parser would
 * have rounded. */
async function solanaRpcCall<T>(
  url: string,
  method: string,
  params: readonly unknown[],
  { signal }: { signal?: AbortSignal | undefined } = {},
): Promise<{ body: RpcEnvelope<T>; text: string }> {
  let response: Response
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: nextId++, method, params }),
      ...(signal && { signal }),
    })
  } catch (error) {
    throw new SolanaRpcError(
      method,
      error instanceof Error ? error.message : 'request failed',
    )
  }
  if (!response.ok) {
    throw new SolanaRpcError(method, httpRefusal(response.status))
  }
  let text: string
  try {
    text = await response.text()
  } catch (error) {
    throw new SolanaRpcError(
      method,
      error instanceof Error ? error.message : 'response body unreadable',
    )
  }
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    throw new SolanaRpcError(method, 'response is not JSON')
  }
  if (typeof body !== 'object' || body === null) {
    throw new SolanaRpcError(method, 'response is not a JSON-RPC envelope')
  }
  if (isEnvelope<T>(body) && body.error) {
    throw new SolanaRpcError(
      method,
      body.error.message ?? 'error',
      body.error.code,
    )
  }
  return { body: body as RpcEnvelope<T>, text }
}

function isEnvelope<T>(body: object): body is RpcEnvelope<T> {
  return 'result' in body || 'error' in body
}

/**
 * One JSON-RPC request to `url`; resolves to the result, as `JSON.parse`
 * reads it. A `u64` the node sends as a JSON number (lamport totals from
 * `getSupply`, say) is rounded past 2^53 by that parse; the kit's own
 * readers avoid it (`getSolBalance` reads the digits off the text, token
 * amounts arrive as strings), and a host that needs exact large integers
 * from other methods should use a client built for it, such as
 * `@solana/kit`, on the same `url`.
 */
export async function solanaRpcRequest<T>(
  url: string,
  method: string,
  params: readonly unknown[],
  options?: { signal?: AbortSignal | undefined },
): Promise<T> {
  const { body } = await solanaRpcCall<T>(url, method, params, options)
  return body.result as T
}

/**
 * Lamports held by `address`, exact. The node sends lamports as a JSON
 * number, which `JSON.parse` rounds past 2^53 (about nine million SOL), so
 * the digits are read off the response text instead of the parsed value.
 */
export async function getSolBalance(
  url: string,
  address: string,
  options?: { signal?: AbortSignal | undefined },
): Promise<bigint> {
  const { body, text } = await solanaRpcCall<{ value: number }>(
    url,
    'getBalance',
    [address, { commitment: READ_COMMITMENT }],
    options,
  )
  const digits = /"value"\s*:\s*(\d+)/.exec(text)?.[1]
  if (digits) return BigInt(digits)
  if (typeof body.result?.value !== 'number') {
    throw new SolanaRpcError('getBalance', 'no balance in the answer')
  }
  return BigInt(body.result.value)
}

/** Lamports as a decimal SOL string, exact (no float); a negative amount,
 * as a transfer delta, keeps its sign in front. */
export function formatSol(lamports: bigint): string {
  const negative = lamports < 0n
  const magnitude = negative ? -lamports : lamports
  const whole = magnitude / 1_000_000_000n
  const fraction = (magnitude % 1_000_000_000n)
    .toString()
    .padStart(9, '0')
    .replace(/0+$/, '')
  const sign = negative ? '-' : ''
  return fraction ? `${sign}${whole}.${fraction}` : `${sign}${whole}`
}

export const TOKEN_PROGRAM_ID = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
export const TOKEN_2022_PROGRAM_ID =
  'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'

export type SolanaTokenBalance = {
  /** The token's mint address. */
  mint: string
  /** Raw amount in the token's base units. */
  amount: bigint
  decimals: number
  /** The amount as a decimal string, as the node formats it. */
  uiAmount: string
  /** Which token program the account belongs to. */
  program: 'token' | 'token-2022'
  /** The token account holding the balance. */
  tokenAccount: string
}

type ParsedTokenAccount = {
  pubkey: string
  account: {
    data: {
      parsed: {
        info: {
          mint: string
          tokenAmount: {
            amount: string
            decimals: number
            uiAmountString: string
          }
        }
      }
    }
  }
}

/**
 * Every token balance `owner` holds, under the Token and Token-2022
 * programs, zero balances included, sorted by mint. Two requests. Mint
 * metadata (symbol, name, logo) is not on chain in this form; a host that
 * needs it brings a token list.
 */
export async function getTokenBalances(
  url: string,
  owner: string,
  options?: { signal?: AbortSignal | undefined },
): Promise<SolanaTokenBalance[]> {
  const programs = [
    ['token', TOKEN_PROGRAM_ID],
    ['token-2022', TOKEN_2022_PROGRAM_ID],
  ] as const
  const results = await Promise.all(
    programs.map(([program, programId]) =>
      solanaRpcRequest<{ value: ParsedTokenAccount[] }>(
        url,
        'getTokenAccountsByOwner',
        [
          owner,
          { programId },
          { encoding: 'jsonParsed', commitment: READ_COMMITMENT },
        ],
        options,
      ).then(({ value }) =>
        value.map((entry): SolanaTokenBalance => {
          const { mint, tokenAmount } = entry.account.data.parsed.info
          return {
            mint,
            amount: BigInt(tokenAmount.amount),
            decimals: tokenAmount.decimals,
            uiAmount: tokenAmount.uiAmountString,
            program,
            tokenAccount: entry.pubkey,
          }
        }),
      ),
    ),
  )
  return results.flat().sort((a, b) => a.mint.localeCompare(b.mint))
}
