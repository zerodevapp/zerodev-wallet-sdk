import { createPublicKey, createVerify, ECDH } from 'node:crypto'
import { canonicalizeEx } from 'json-canonicalize'
import {
  concat,
  type Hex,
  hashMessage,
  keccak256,
  numberToHex,
  toHex,
  toRlp,
} from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { hashAuthorization } from 'viem/utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createServerWalletClient } from '../../client/createServerWalletClient.js'
import type { Client } from '../../client/types.js'
import { createPrivateKeyStamper } from '../../stampers/privateKeyStamper.js'
import type { SigningStamper, Stamp } from '../../stampers/types.js'
import type { TurnkeyPayload } from '../wallet/signingUtils.js'
import { createServerWallet } from './createServerWallet.js'
import { createServerWalletAddress } from './createServerWalletAddress.js'
import { getServerWallets } from './getServerWallets.js'
import { sign7702Authorization } from './sign7702Authorization.js'
import { signMessage } from './signMessage.js'
import { signTransaction } from './signTransaction.js'
import { signTypedDataV4 } from './signTypedDataV4.js'

const NOW = 1_700_000_000_000
const BASE_URL = 'https://kms.test/api/v1'
const WALLET = { walletId: 'wallet', walletAddress: `0x${'11'.repeat(20)}` }
const PATH = "m/44'/60'/0'/0/1"
const ADDRESS = {
  walletId: 'wallet',
  turnkeyId: 'account',
  path: PATH,
  walletAddress: `0x${'22'.repeat(20)}`,
}
// P-256 test key from RFC 6979, appendix A.2.5, and its published compressed public key.
const TEST_PRIVATE_KEY =
  'c9afa9d845ba75166b5c215767b1d6934e50c3db36e89b127b8a622b120f6721'
const TEST_PUBLIC_KEY =
  '0360fed4ba255a9d31c961eb74c6356d68c049b8923b61fa6ce669622e60f29fb6'

/** Stamps by echoing the payload so tests can read back exactly what was signed. */
function echoStamper(): SigningStamper {
  return {
    stamp: vi.fn(async (payload: string) => ({
      stampHeaderName: 'X-Stamp',
      stampHeaderValue: `signed:${payload}`,
    })),
  } as unknown as SigningStamper
}

function fakeClient(
  stamper: SigningStamper,
  options: { organizationId?: string; response?: unknown } = {},
) {
  const request = vi.fn(async () => options.response ?? {})
  const client = {
    apiKeyStamper: stamper,
    request,
    organizationId: options.organizationId,
    transport: { url: BASE_URL },
  } as unknown as Client<undefined, SigningStamper>
  return { client, request }
}

/** The bytes the KMS rebuilds for a POST from its own method and path and the body string it received. */
function kmsPostBytes(path: string, body: unknown) {
  return JSON.stringify({
    body: JSON.stringify(body),
    method: 'POST',
    path: `/api/v1/${path}`,
  })
}

/** The bytes the KMS rebuilds for a GET from its own method and path and the `X-Timestamp` value as a number. */
function kmsGetBytes(path: string, timestamp: number) {
  return JSON.stringify({ method: 'GET', path: `/api/v1/${path}`, timestamp })
}

function firstCall<Body>(request: ReturnType<typeof vi.fn>) {
  return request.mock.calls[0]![0] as unknown as {
    path: string
    method: string
    body: Body
    headers: Record<string, string>
  }
}

/** The Turnkey activity the KMS rebuilds in `turnkey.CreateWalletPayload`. */
function createWalletActivity(organizationId: string, timestampMs: number) {
  return {
    organizationId,
    parameters: {
      accounts: [
        {
          addressFormat: 'ADDRESS_FORMAT_ETHEREUM',
          curve: 'CURVE_SECP256K1',
          path: "m/44'/60'/0'/0/0",
          pathFormat: 'PATH_FORMAT_BIP32',
        },
      ],
      walletName: `default wallet-${timestampMs}`,
    },
    timestampMs: String(timestampMs),
    type: 'ACTIVITY_TYPE_CREATE_WALLET',
  }
}

/**
 * Mirrors `stampcheck.VerifyAPIKeyStamp` from the point the KMS holds the
 * canonical bytes: decode the envelope, decompress the key, sha256 the bytes,
 * check the DER signature. Callers pass those bytes.
 */
function verifyLikeKms(stampHeaderValue: string, payload: string) {
  const envelope = JSON.parse(
    Buffer.from(stampHeaderValue, 'base64url').toString(),
  ) as { publicKey: string; scheme: string; signature: string }
  const point = Buffer.from(
    ECDH.convertKey(
      envelope.publicKey,
      'prime256v1',
      'hex',
      'hex',
      'uncompressed',
    ) as string,
    'hex',
  )
  const key = createPublicKey({
    key: {
      kty: 'EC',
      crv: 'P-256',
      x: point.subarray(1, 33).toString('base64url'),
      y: point.subarray(33).toString('base64url'),
    },
    format: 'jwk',
  })
  const verified = createVerify('SHA256')
    .update(payload)
    .verify(key, envelope.signature, 'hex')
  return { envelope, verified }
}

/** The Turnkey activity the KMS rebuilds in `turnkey.CreateWalletAccountsPayload`. */
function createWalletAccountsActivity(
  organizationId: string,
  walletId: string,
  path: string,
  timestampMs: number,
) {
  return {
    organizationId,
    parameters: {
      accounts: [
        {
          addressFormat: 'ADDRESS_FORMAT_ETHEREUM',
          curve: 'CURVE_SECP256K1',
          path,
          pathFormat: 'PATH_FORMAT_BIP32',
        },
      ],
      walletId,
    },
    timestampMs: String(timestampMs),
    type: 'ACTIVITY_TYPE_CREATE_WALLET_ACCOUNTS',
  }
}

type CreateWalletBody = { timestampMs: number; stamp: Stamp }
type CreateAddressBody = {
  walletId: string
  path: string
  timestamp: string
  stamp: Stamp
}

describe('createServerWallet', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('produces two stamps the KMS verifier accepts over the bytes it hashes', async () => {
    const { client, request } = fakeClient(
      createPrivateKeyStamper(TEST_PRIVATE_KEY),
      { response: WALLET },
    )

    await createServerWallet(client, {
      projectId: 'project',
      organizationId: 'org',
    })

    const call = firstCall<CreateWalletBody>(request)
    const outer = verifyLikeKms(
      call.headers['X-Agent-Stamp']!,
      kmsPostBytes('project/server-wallet/wallets', call.body),
    )
    const inner = verifyLikeKms(
      call.body.stamp.stampHeaderValue,
      canonicalizeEx(createWalletActivity('org', call.body.timestampMs)),
    )
    expect(outer.verified).toBe(true)
    expect(outer.envelope.publicKey).toBe(TEST_PUBLIC_KEY)
    expect(inner.verified).toBe(true)
    expect(inner.envelope.publicKey).toBe(TEST_PUBLIC_KEY)
  })

  it('stamps the method, path and body that reach the KMS', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      json: async () => WALLET,
    }))
    vi.stubGlobal('fetch', fetchMock)
    const client = createServerWalletClient({
      organizationId: 'org',
      privateKey: TEST_PRIVATE_KEY,
      proxyBaseUrl: BASE_URL,
    })

    await client.createServerWallet({ projectId: 'project' })

    // Rebuild the bytes as the KMS does, from the URL and the body on the wire.
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ]
    const { pathname, search } = new URL(url)
    const { verified } = verifyLikeKms(
      (init.headers as Record<string, string>)['X-Agent-Stamp']!,
      JSON.stringify({
        body: init.body,
        method: init.method,
        path: pathname + search,
      }),
    )
    expect(verified).toBe(true)
  })

  it('signs the CREATE_WALLET activity the KMS rebuilds, then posts the stamps where the KMS reads them', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
    const stamper = echoStamper()
    const { client, request } = fakeClient(stamper, { response: WALLET })

    await expect(
      createServerWallet(client, {
        projectId: 'project',
        organizationId: 'org',
      }),
    ).resolves.toEqual(WALLET)

    // What was signed: the inner stamp covers the activity the KMS rebuilds
    // from `timestampMs`, the outer stamp covers the method, the path and the
    // body as sent.
    const call = firstCall<CreateWalletBody>(request)
    const activity = canonicalizeEx(createWalletActivity('org', NOW))
    const [innerPayload, outerPayload] = vi
      .mocked(stamper.stamp)
      .mock.calls.map(([payload]) => payload)
    expect(innerPayload).toBe(activity)
    expect(outerPayload).toBe(
      kmsPostBytes('project/server-wallet/wallets', call.body),
    )

    // Where each stamp landed: inner in the body, outer in the agent header.
    expect(call.path).toBe('project/server-wallet/wallets')
    expect(call.method).toBe('POST')
    expect(call.body).toEqual({
      timestampMs: NOW,
      stamp: {
        stampHeaderName: 'X-Stamp',
        stampHeaderValue: `signed:${activity}`,
      },
    })
    expect(call.headers).toEqual({
      'X-Agent-Stamp': `signed:${outerPayload}`,
    })
  })

  it('falls back to the client organizationId', async () => {
    const stamper = echoStamper()
    const { client } = fakeClient(stamper, { organizationId: 'client-org' })

    await createServerWallet(client, { projectId: 'project' })

    const [innerPayload] = vi.mocked(stamper.stamp).mock.calls[0]!
    expect(JSON.parse(innerPayload).organizationId).toBe('client-org')
  })

  it('prefers the organizationId in params over the client one', async () => {
    const stamper = echoStamper()
    const { client } = fakeClient(stamper, { organizationId: 'client-org' })

    await createServerWallet(client, {
      projectId: 'project',
      organizationId: 'params-org',
    })

    const [innerPayload] = vi.mocked(stamper.stamp).mock.calls[0]!
    expect(JSON.parse(innerPayload).organizationId).toBe('params-org')
  })

  it('embeds the inner stamp under X-Stamp whatever the stamper names its header', async () => {
    // A custom SigningStamper (HSM, cloud KMS) may name its header anything.
    // The KMS validates the embedded name as X-Stamp and rejects others.
    const stamper = {
      stamp: async (payload: string) => ({
        stampHeaderName: 'X-Agent-Stamp',
        stampHeaderValue: `signed:${payload}`,
      }),
    } as unknown as SigningStamper
    const { client, request } = fakeClient(stamper)

    await createServerWallet(client, {
      projectId: 'project',
      organizationId: 'org',
    })

    expect(
      firstCall<CreateWalletBody>(request).body.stamp.stampHeaderName,
    ).toBe('X-Stamp')
  })

  it('throws before stamping when no organizationId is available', async () => {
    const stamper = echoStamper()
    const { client, request } = fakeClient(stamper)

    await expect(
      createServerWallet(client, { projectId: 'project' }),
    ).rejects.toThrow('createServerWallet needs an organizationId')
    expect(stamper.stamp).not.toHaveBeenCalled()
    expect(request).not.toHaveBeenCalled()
  })
})

describe('getServerWallets', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('stamps the method, path and X-Timestamp value the KMS rebuilds and sends it under the agent header', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
    const stamper = echoStamper()
    const addresses = { walletAddresses: [WALLET.walletAddress] }
    const { client, request } = fakeClient(stamper, { response: addresses })

    await expect(
      getServerWallets(client, { projectId: 'project' }),
    ).resolves.toEqual(addresses)

    // A GET carries no body. The stamp signs the method, the path and the timestamp header.
    const signed = kmsGetBytes('project/server-wallet/wallets', NOW)
    expect(vi.mocked(stamper.stamp).mock.calls).toEqual([[signed]])
    const call = firstCall<undefined>(request)
    expect(call.path).toBe('project/server-wallet/wallets')
    expect(call.method).toBe('GET')
    expect(call.body).toBeUndefined()
    expect(call.headers).toEqual({
      'X-Timestamp': String(NOW),
      'X-Agent-Stamp': `signed:${signed}`,
    })
  })

  it('produces a stamp the KMS verifier accepts over the bytes it rebuilds from the request', async () => {
    const { client, request } = fakeClient(
      createPrivateKeyStamper(TEST_PRIVATE_KEY),
      { response: { walletAddresses: [] } },
    )

    await getServerWallets(client, { projectId: 'project' })

    const call = firstCall<undefined>(request)
    const { envelope, verified } = verifyLikeKms(
      call.headers['X-Agent-Stamp']!,
      kmsGetBytes(
        'project/server-wallet/wallets',
        Number(call.headers['X-Timestamp']),
      ),
    )
    expect(verified).toBe(true)
    expect(envelope.publicKey).toBe(TEST_PUBLIC_KEY)
  })

  it('returns an empty list when the KMS answers null for an empty set', async () => {
    const { client } = fakeClient(echoStamper(), {
      response: { walletAddresses: null },
    })

    await expect(
      getServerWallets(client, { projectId: 'project' }),
    ).resolves.toEqual({ walletAddresses: [] })
  })

  it('needs no organizationId: the KMS resolves the set from the agent key', async () => {
    const { client } = fakeClient(echoStamper(), {
      response: { walletAddresses: [] },
    })

    await expect(
      getServerWallets(client, { projectId: 'project' }),
    ).resolves.toEqual({ walletAddresses: [] })
  })
})

describe('createServerWalletAddress', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('produces two stamps the KMS verifier accepts over the bytes it hashes', async () => {
    const { client, request } = fakeClient(
      createPrivateKeyStamper(TEST_PRIVATE_KEY),
      { response: ADDRESS },
    )

    await createServerWalletAddress(client, {
      projectId: 'project',
      organizationId: 'org',
      walletId: 'wallet',
      path: PATH,
    })

    const call = firstCall<CreateAddressBody>(request)
    const outer = verifyLikeKms(
      call.headers['X-Agent-Stamp']!,
      kmsPostBytes('project/server-wallet/wallet-addresses', call.body),
    )
    const inner = verifyLikeKms(
      call.body.stamp.stampHeaderValue,
      canonicalizeEx(
        createWalletAccountsActivity(
          'org',
          'wallet',
          PATH,
          Date.parse(call.body.timestamp),
        ),
      ),
    )
    expect(outer.verified).toBe(true)
    expect(outer.envelope.publicKey).toBe(TEST_PUBLIC_KEY)
    expect(inner.verified).toBe(true)
    expect(inner.envelope.publicKey).toBe(TEST_PUBLIC_KEY)
  })

  it('signs the CREATE_WALLET_ACCOUNTS activity the KMS rebuilds, then posts the stamps where the KMS reads them', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
    const stamper = echoStamper()
    const { client, request } = fakeClient(stamper, { response: ADDRESS })

    await expect(
      createServerWalletAddress(client, {
        projectId: 'project',
        organizationId: 'org',
        walletId: 'wallet',
        path: PATH,
      }),
    ).resolves.toEqual(ADDRESS)

    const call = firstCall<CreateAddressBody>(request)
    const activity = canonicalizeEx(
      createWalletAccountsActivity('org', 'wallet', PATH, NOW),
    )
    const [innerPayload, outerPayload] = vi
      .mocked(stamper.stamp)
      .mock.calls.map(([payload]) => payload)
    expect(innerPayload).toBe(activity)
    expect(outerPayload).toBe(
      kmsPostBytes('project/server-wallet/wallet-addresses', call.body),
    )

    expect(call.path).toBe('project/server-wallet/wallet-addresses')
    expect(call.method).toBe('POST')
    expect(call.body).toEqual({
      walletId: 'wallet',
      path: PATH,
      timestamp: new Date(NOW).toISOString(),
      stamp: {
        stampHeaderName: 'X-Stamp',
        stampHeaderValue: `signed:${activity}`,
      },
    })
    expect(call.headers).toEqual({
      'X-Agent-Stamp': `signed:${outerPayload}`,
    })
  })

  it('falls back to the client organizationId', async () => {
    const stamper = echoStamper()
    const { client } = fakeClient(stamper, { organizationId: 'client-org' })

    await createServerWalletAddress(client, {
      projectId: 'project',
      walletId: 'wallet',
      path: PATH,
    })

    const [innerPayload] = vi.mocked(stamper.stamp).mock.calls[0]!
    expect(JSON.parse(innerPayload).organizationId).toBe('client-org')
  })

  it.each([
    ["m/44'/60'/0'/1/0", 'a change branch other than 0'],
    ["m/44'/60'/0'/0/01", 'a leading zero in the index'],
    ["44'/60'/0'/0/1", 'no root'],
  ])('rejects %s (%s) before stamping', async (path) => {
    const stamper = echoStamper()
    const { client, request } = fakeClient(stamper, { organizationId: 'org' })

    await expect(
      createServerWalletAddress(client, {
        projectId: 'project',
        walletId: 'wallet',
        path,
      }),
    ).rejects.toThrow("path must be of the form m/44'/60'/0'/0/<n>")
    expect(stamper.stamp).not.toHaveBeenCalled()
    expect(request).not.toHaveBeenCalled()
  })

  it('throws before stamping when no organizationId is available', async () => {
    const stamper = echoStamper()
    const { client, request } = fakeClient(stamper)

    await expect(
      createServerWalletAddress(client, {
        projectId: 'project',
        walletId: 'wallet',
        path: PATH,
      }),
    ).rejects.toThrow('createServerWalletAddress needs an organizationId')
    expect(stamper.stamp).not.toHaveBeenCalled()
    expect(request).not.toHaveBeenCalled()
  })
})

type SignBody = Record<string, unknown> & { turnkeyPayload: TurnkeyPayload }

type SignCase = {
  name: string
  route: string
  run: (
    client: Client<undefined, SigningStamper>,
    options?: { withoutOrganizationId?: boolean },
  ) => Promise<Hex>
  /** What the wallet signs; the test signs it as the owner so the response passes recovery. */
  hash: Hex
  bodyFields: Record<string, unknown>
}

describe('server wallet sign actions', () => {
  const owner = privateKeyToAccount(`0x${'11'.repeat(32)}`)
  const base = { projectId: 'project', address: owner.address }
  const org = (options?: { withoutOrganizationId?: boolean }) =>
    options?.withoutOrganizationId ? {} : { organizationId: 'org' }
  const tx = 'f86c808504a817c80082520894'
  const typedData = '{"domain":{"chainId":"1"},"types":{}}'
  const typedDataHash = keccak256(toHex(typedData))
  const authorization = {
    address: `0x${'22'.repeat(20)}` as Hex,
    chainId: 421614,
    nonce: 0,
  }
  // 0x05 || RLP([chainId, address, nonce]), the bytes the KMS decodes.
  const unsignedAuthorization = concat([
    '0x05',
    toRlp([numberToHex(authorization.chainId), authorization.address, '0x']),
  ]).slice(2)
  const authorizationHash = hashAuthorization(authorization)

  const cases: SignCase[] = [
    {
      name: 'signMessage',
      route: 'message',
      run: (client, options) =>
        signMessage(client, {
          ...base,
          ...org(options),
          message: 'hello',
          encoding: 'utf8',
        }),
      hash: hashMessage('hello'),
      bodyFields: { message: 'hello', encoding: 'utf8' },
    },
    {
      name: 'signTransaction',
      route: 'transaction',
      run: (client, options) =>
        signTransaction(client, {
          ...base,
          ...org(options),
          unsignedTransaction: tx,
        }),
      hash: keccak256(`0x${tx}`),
      bodyFields: { unsignedTransaction: tx },
    },
    {
      name: 'signTypedDataV4',
      route: 'typed-data-v4',
      run: (client, options) =>
        signTypedDataV4(client, {
          ...base,
          ...org(options),
          unsignedTypedDataV4: typedData,
          encoding: 'utf8',
          typedDataHash: typedDataHash.slice(2),
        }),
      hash: typedDataHash,
      bodyFields: { unsignedTypedDataV4: typedData, encoding: 'utf8' },
    },
    {
      name: 'sign7702Authorization',
      route: '7702-authorization',
      run: (client, options) =>
        sign7702Authorization(client, {
          ...base,
          ...org(options),
          unsignedTransaction: unsignedAuthorization,
          hashedAuthorization: authorizationHash.slice(2),
        }),
      hash: authorizationHash,
      bodyFields: { unsignedTransaction: unsignedAuthorization },
    },
  ]

  it.each(cases)(
    '$name falls back to the client organizationId',
    async ({ run, hash }) => {
      const signature = await owner.sign({ hash })
      const { client, request } = fakeClient(echoStamper(), {
        organizationId: 'client-org',
        response: { signature },
      })

      await expect(run(client, { withoutOrganizationId: true })).resolves.toBe(
        signature,
      )
      expect(
        firstCall<SignBody>(request).body.turnkeyPayload.organizationId,
      ).toBe('client-org')
    },
  )

  it.each(cases)(
    '$name throws before stamping when no organizationId is available',
    async ({ name, run }) => {
      const stamper = echoStamper()
      const { client, request } = fakeClient(stamper)

      await expect(
        run(client, { withoutOrganizationId: true }),
      ).rejects.toThrow(`${name} needs an organizationId`)
      expect(stamper.stamp).not.toHaveBeenCalled()
      expect(request).not.toHaveBeenCalled()
    },
  )

  it.each(cases)(
    '$name posts to the agent route with no session and returns the signature',
    async ({ route, run, hash, bodyFields }) => {
      const signature = await owner.sign({ hash })
      const { client, request } = fakeClient(echoStamper(), {
        response: { signature },
      })

      await expect(run(client)).resolves.toBe(signature)

      const call = firstCall<SignBody>(request)
      expect(call.path).toBe(`project/server-wallet/sign/${route}`)
      expect(call.method).toBe('POST')
      expect(call.headers).toEqual({
        'X-Agent-Stamp': `signed:${kmsPostBytes(`project/server-wallet/sign/${route}`, call.body)}`,
      })
      expect(call.body).toEqual({
        ...bodyFields,
        turnkeyPayload: {
          type: 'ACTIVITY_TYPE_SIGN_RAW_PAYLOAD_V2',
          timestampMs: expect.any(String),
          organizationId: 'org',
          parameters: {
            signWith: owner.address,
            payload: hash.slice(2),
            encoding: 'PAYLOAD_ENCODING_HEXADECIMAL',
            hashFunction: 'HASH_FUNCTION_NO_OP',
          },
        },
        stampHeader: {
          stampHeaderName: 'X-Stamp',
          stampHeaderValue: `signed:${canonicalizeEx(call.body.turnkeyPayload)}`,
        },
      })
    },
  )
})
