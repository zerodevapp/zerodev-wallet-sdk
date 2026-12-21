import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  formatSol,
  getSolBalance,
  getTokenBalances,
  SolanaRpcError,
  solanaRpcRequest,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
} from './rpc'

const URL = 'https://rpc.example/'

function answer(body: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
    ...init,
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('solanaRpcRequest', () => {
  it('posts a JSON-RPC envelope and returns the result', async () => {
    const fetch = vi.fn(async () =>
      answer({ jsonrpc: '2.0', id: 1, result: 7 }),
    )
    vi.stubGlobal('fetch', fetch)
    await expect(solanaRpcRequest(URL, 'getSlot', [])).resolves.toBe(7)
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(URL)
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body as string)).toMatchObject({
      jsonrpc: '2.0',
      method: 'getSlot',
      params: [],
    })
  })

  it('turns a node error into SolanaRpcError with its code', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        answer({
          jsonrpc: '2.0',
          id: 1,
          error: { code: -32602, message: 'bad' },
        }),
      ),
    )
    const error = await solanaRpcRequest(URL, 'getBalance', ['x']).catch(
      (e: unknown) => e,
    )
    expect(error).toBeInstanceOf(SolanaRpcError)
    expect((error as SolanaRpcError).code).toBe(-32602)
    expect((error as SolanaRpcError).message).toBe('getBalance: bad')
  })

  it('names the rate limit on a 429, and wraps a transport failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('', { status: 429 })),
    )
    await expect(solanaRpcRequest(URL, 'getBalance', ['x'])).rejects.toThrow(
      'HTTP 429: rate limited; set your own rpcUrl on the network',
    )
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('', { status: 403 })),
    )
    await expect(solanaRpcRequest(URL, 'getBalance', ['x'])).rejects.toThrow(
      'HTTP 403: this endpoint refuses app traffic',
    )
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch')
      }),
    )
    await expect(solanaRpcRequest(URL, 'getBalance', ['x'])).rejects.toThrow(
      'getBalance: Failed to fetch',
    )
  })
})

describe('getSolBalance and formatSol', () => {
  it('reads lamports as a bigint at confirmed commitment, and formats them exactly', async () => {
    const fetch = vi.fn(async (_url: string, _init?: RequestInit) =>
      answer({
        jsonrpc: '2.0',
        id: 1,
        result: { context: { slot: 1 }, value: 1_500_000_000 },
      }),
    )
    vi.stubGlobal('fetch', fetch)
    await expect(getSolBalance(URL, 'addr')).resolves.toBe(1_500_000_000n)
    const init = fetch.mock.calls[0]?.[1]
    expect(JSON.parse(init?.body as string).params).toEqual([
      'addr',
      { commitment: 'confirmed' },
    ])
    expect(formatSol(1_500_000_000n)).toBe('1.5')
    expect(formatSol(0n)).toBe('0')
    expect(formatSol(1n)).toBe('0.000000001')
    expect(formatSol(123_456_789_012n)).toBe('123.456789012')
    expect(formatSol(-1_500_000_000n)).toBe('-1.5')
    expect(formatSol(-1n)).toBe('-0.000000001')
    expect(formatSol(-2_000_000_000n)).toBe('-2')
  })

  it('wraps an unreadable or malformed body as SolanaRpcError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => answer(null)),
    )
    await expect(solanaRpcRequest(URL, 'getSlot', [])).rejects.toThrow(
      'getSlot: response is not a JSON-RPC envelope',
    )
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        const response = new Response('', { status: 200 })
        response.text = async () => {
          throw new TypeError('terminated')
        }
        return response
      }),
    )
    await expect(solanaRpcRequest(URL, 'getSlot', [])).rejects.toThrow(
      'getSlot: terminated',
    )
  })

  it('keeps every digit of a balance past 2^53', async () => {
    // Nine billion SOL in lamports, beyond what a JSON number holds exactly.
    const exact = '9007199254740993000000000'
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            `{"jsonrpc":"2.0","id":1,"result":{"context":{"slot":1},"value":${exact}}}`,
            { status: 200 },
          ),
      ),
    )
    await expect(getSolBalance(URL, 'whale')).resolves.toBe(BigInt(exact))
  })
})

describe('getTokenBalances', () => {
  it('asks both token programs and merges, sorted by mint', async () => {
    const account = (
      pubkey: string,
      mint: string,
      amount: string,
      decimals: number,
    ) => ({
      pubkey,
      account: {
        data: {
          parsed: {
            info: {
              mint,
              tokenAmount: {
                amount,
                decimals,
                uiAmountString: `${Number(amount) / 10 ** decimals}`,
              },
            },
          },
        },
      },
    })
    const fetch = vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(init.body as string) as {
        params: [string, { programId: string }, unknown]
      }
      const program = body.params[1].programId
      expect(body.params[2]).toEqual({
        encoding: 'jsonParsed',
        commitment: 'confirmed',
      })
      return answer({
        jsonrpc: '2.0',
        id: 1,
        result: {
          value:
            program === TOKEN_PROGRAM_ID
              ? [account('acc-usdc', 'EPjF-usdc', '2500000', 6)]
              : [account('acc-pyusd', '2b1k-pyusd', '10', 6)],
        },
      })
    })
    vi.stubGlobal('fetch', fetch)
    const balances = await getTokenBalances(URL, 'owner')
    expect(fetch).toHaveBeenCalledTimes(2)
    const programs = fetch.mock.calls.map(
      ([, init]) =>
        (
          JSON.parse(init.body as string) as {
            params: [string, { programId: string }]
          }
        ).params[1].programId,
    )
    expect(programs).toEqual([TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID])
    expect(balances).toEqual([
      {
        mint: '2b1k-pyusd',
        amount: 10n,
        decimals: 6,
        uiAmount: '0.00001',
        program: 'token-2022',
        tokenAccount: 'acc-pyusd',
      },
      {
        mint: 'EPjF-usdc',
        amount: 2_500_000n,
        decimals: 6,
        uiAmount: '2.5',
        program: 'token',
        tokenAccount: 'acc-usdc',
      },
    ])
  })
})
