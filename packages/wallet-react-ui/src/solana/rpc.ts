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
    throw new SolanaRpcError(
      method,
      `HTTP ${response.status}${response.status === 429 ? ' (rate limited: set your own rpcUrl on the network)' : ''}`,
    )
  }
  const text = await response.text()
  let body: RpcEnvelope<T>
  try {
    body = JSON.parse(text) as RpcEnvelope<T>
  } catch {
    throw new SolanaRpcError(method, 'response is not JSON')
  }
  if (body.error) {
    throw new SolanaRpcError(
      method,
      body.error.message ?? 'error',
      body.error.code,
    )
  }
  return { body, text }
}

/** One JSON-RPC request to `url`; resolves to the result. */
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

/** Lamports as a decimal SOL string, exact (no float). */
export function formatSol(lamports: bigint): string {
  const whole = lamports / 1_000_000_000n
  const fraction = (lamports % 1_000_000_000n)
    .toString()
    .padStart(9, '0')
    .replace(/0+$/, '')
  return fraction ? `${whole}.${fraction}` : whole.toString()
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
