import { canonicalizeEx } from 'json-canonicalize'
import type { Hex } from 'viem'
import {
  hashMessage,
  isAddress,
  isAddressEqual,
  keccak256,
  recoverAddress,
  toHex,
  zeroAddress,
} from 'viem'
import type { Client } from '../../client/types.js'
import { TURNKEY_STAMP_HEADER } from '../../constants.js'
import type { SigningStamper } from '../../stampers/types.js'
import {
  boundPostPayload,
  pathWithQuery,
} from '../../utils/boundStampPayload.js'

export type TurnkeyPayload = {
  type: string
  timestampMs: string
  organizationId: string
  parameters: {
    signWith: string
    payload: string
    encoding: string
    hashFunction: string
  }
}

export function buildTurnkeyPayload(
  organizationId: string,
  address: Hex,
  payloadHash: string,
): TurnkeyPayload {
  if (
    !isAddress(address, { strict: false }) ||
    isAddressEqual(address, zeroAddress)
  ) {
    throw new Error(
      `Refusing to sign with an invalid or zero address: ${address}`,
    )
  }
  const normalizedPayloadHash = payloadHash.replace(/^0x/, '')
  if (!/^[0-9a-fA-F]{64}$/.test(normalizedPayloadHash)) {
    throw new Error('Refusing to sign a payload that is not a 32-byte hex hash')
  }
  return {
    type: 'ACTIVITY_TYPE_SIGN_RAW_PAYLOAD_V2',
    timestampMs: Date.now().toString(),
    organizationId,
    parameters: {
      signWith: address,
      payload: normalizedPayloadHash,
      encoding: 'PAYLOAD_ENCODING_HEXADECIMAL',
      hashFunction: 'HASH_FUNCTION_NO_OP',
    },
  }
}

/**
 * `token` is the user's session for `sign/*` routes. Server wallets call
 * `server-wallet/sign/*` with an agent key and no session, so they omit it
 * and pass `outerStampHeader: AGENT_STAMP_HEADER`, the header the KMS reads
 * agent stamps from. User routes leave it unset and the stamp's own header
 * name is used.
 */
export async function sendSigningRequest(
  client: Client<undefined, SigningStamper>,
  params: {
    projectId: string
    token?: string | undefined
    path: string
    turnkeyPayload: TurnkeyPayload
    bodyFields: Record<string, unknown>
    /** Header the KMS reads the outer stamp from. Defaults to the stamper's own. */
    outerStampHeader?: string
    /**
     * Sign the method and path along with the body. Server-wallet routes require it.
     * TODO: Remove the flag once DPL-1018 moves user routes to this form.
     */
    boundOuterStamp?: boolean
  },
): Promise<Hex> {
  const { projectId, token, path, turnkeyPayload, bodyFields } = params

  // Inner stamp over the Turnkey payload (for Turnkey verification)
  const innerBodyString = canonicalizeEx(turnkeyPayload)
  const innerStamp = await client.apiKeyStamper.stamp(innerBodyString)

  // Build full body with inner stamp embedded. The KMS relays it to Turnkey
  // under the header named here and accepts only `X-Stamp`, whatever the
  // stamper calls its own header.
  const fullBody = {
    ...bodyFields,
    turnkeyPayload,
    stampHeader: {
      stampHeaderName: TURNKEY_STAMP_HEADER,
      stampHeaderValue: innerStamp.stampHeaderValue,
    },
  }

  // Outer stamp for the KMS middleware. Server-wallet routes also sign the method and path.
  const fullBodyString = canonicalizeEx(fullBody)
  const outerStamp = await client.apiKeyStamper.stamp(
    params.boundOuterStamp
      ? boundPostPayload(
          pathWithQuery(client.transport.url, `${projectId}/${path}`),
          JSON.stringify(fullBody),
        )
      : fullBodyString,
  )
  const outerHeader = params.outerStampHeader ?? outerStamp.stampHeaderName

  const response = await client.request({
    path: `${projectId}/${path}`,
    method: 'POST',
    body: fullBody,
    headers: {
      [outerHeader]: outerStamp.stampHeaderValue,
      ...(token && { Authorization: `Bearer ${token}` }),
    },
  })
  const signature = response?.signature
  if (typeof signature !== 'string' || !signature) {
    throw new Error('Signing response did not contain a valid signature')
  }

  const normalizedSignature = (
    signature.startsWith('0x') ? signature : `0x${signature}`
  ) as Hex
  const recoveredAddress = await recoverAddress({
    hash: `0x${turnkeyPayload.parameters.payload}`,
    signature: normalizedSignature,
  })
  if (
    !isAddressEqual(recoveredAddress, turnkeyPayload.parameters.signWith as Hex)
  ) {
    throw new Error(
      `Signing response did not recover to expected owner ${turnkeyPayload.parameters.signWith}.`,
    )
  }

  return normalizedSignature
}

/**
 * Compute payload hash for message signing (EIP-191).
 * Uses viem's hashMessage directly to guarantee correct EIP-191 hashing.
 */
export function computeMessagePayloadHash(
  message: string,
  encoding: 'utf8' | 'hex',
): string {
  if (encoding === 'utf8') {
    return hashMessage(message).slice(2)
  }
  const hex = message.replace(/^0x/, '')
  return hashMessage({ raw: `0x${hex}` as Hex }).slice(2)
}

/**
 * Compute payload hash for data signing (transaction, user operation).
 * Hashes the raw decoded bytes: keccak256(hexDecode(hexData))
 */
export function computeDataPayloadHash(
  data: string,
  encoding: 'utf8' | 'hex',
): string {
  let hexData: string
  if (encoding === 'utf8') {
    hexData = toHex(data).slice(2)
  } else {
    hexData = data.replace(/^0x/, '')
  }

  return keccak256(`0x${hexData}` as Hex).slice(2)
}
