import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  boundGetPayload,
  boundPostPayload,
  pathWithQuery,
} from './boundStampPayload.js'

// Vectors from doorway-kms, `stampcheck/testdata/stamped_bytes_vectors.json`.
const PROJECT = '9b4c6f0e-55aa-4c1e-9d2b-3f1a7e8c0d12'
const WALLETS = `/api/v1/${PROJECT}/server-wallet/wallets?wallet_set_name=treasury`

const sha256 = (payload: string) =>
  createHash('sha256').update(payload).digest('hex')

describe('pathWithQuery', () => {
  it('keeps the base path and the query', () => {
    expect(
      pathWithQuery(
        'https://kms.staging.zerodev.app/api/v1',
        `${PROJECT}/server-wallet/wallets?wallet_set_name=treasury`,
      ),
    ).toBe(WALLETS)
  })

  it('returns the path alone when there is no query', () => {
    expect(
      pathWithQuery(
        'https://kms.staging.zerodev.app/api/v1',
        `${PROJECT}/server-wallet/wallets`,
      ),
    ).toBe(`/api/v1/${PROJECT}/server-wallet/wallets`)
  })
})

describe('boundGetPayload', () => {
  it('matches the KMS vector for a server-wallet GET', () => {
    const payload = boundGetPayload(WALLETS, 1764000000000)

    expect(payload).toBe(
      `{"method":"GET","path":"${WALLETS}","timestamp":1764000000000}`,
    )
    expect(sha256(payload)).toBe(
      '5d0f2897666df7013d861bdfc95282da792fba17cd650e8b66ad7ac9ecb061ec',
    )
  })
})

describe('boundPostPayload', () => {
  it('matches the KMS vector for a server-wallet POST', () => {
    const body =
      '{"message":"hello","encoding":"utf8","turnkeyPayload":{"type":"ACTIVITY_TYPE_SIGN_RAW_PAYLOAD_V2","timestampMs":"1764000000000","organizationId":"sub-org","parameters":{"signWith":"0xabc","payload":"0x00","encoding":"PAYLOAD_ENCODING_HEXADECIMAL","hashFunction":"HASH_FUNCTION_NO_OP"}},"stampHeader":{"stampHeaderName":"X-Stamp","stampHeaderValue":"eyJwdWJsaWNLZXkiOiIwMiJ9"}}'

    expect(
      sha256(
        boundPostPayload(
          `/api/v1/${PROJECT}/server-wallet/sign/message?wallet_set_name=treasury`,
          body,
        ),
      ),
    ).toBe('3112986a052a7c0263b826c234f5a337304abed334d618d3ec1b2148f17d7b94')
  })

  it('matches the KMS vector for a body with characters that JSON escapes or keeps', () => {
    const body = '{\n\t"name": "Zoë 😀 <a&b> \\\\ \\" \u2028 /"\n}'

    expect(sha256(boundPostPayload(`/api/v1/${PROJECT}/whoami`, body))).toBe(
      '1e0d255a009df81e3b4c8f7439683b217aa39fe6e52041dc785fe3a68bbbabf2',
    )
  })

  it('matches the KMS vector for an empty body', () => {
    expect(
      boundPostPayload(`/api/v1/${PROJECT}/server-wallet/owner/whoami`, ''),
    ).toBe(
      `{"body":"","method":"POST","path":"/api/v1/${PROJECT}/server-wallet/owner/whoami"}`,
    )
  })
})
