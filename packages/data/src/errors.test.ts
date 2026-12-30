import { describe, expect, it } from 'vitest'
import { DataApiError } from './errors.js'

const url = 'https://data.example/v1/me/transaction-history'

describe('DataApiError', () => {
  it('puts the reason the Data API gave in the message', () => {
    const error = new DataApiError({
      status: 400,
      body: { error: 'invalid chainIds' },
      url,
    })
    expect(error.message).toBe(
      'Data API request failed with status 400: invalid chainIds',
    )
  })

  it.each([null, 'Bad Gateway', { error: 502 }, { message: 'nope' }])(
    'keeps the status-only message for the body %j',
    (body) => {
      const error = new DataApiError({ status: 502, body, url })
      expect(error.message).toBe('Data API request failed with status 502')
    },
  )
})
