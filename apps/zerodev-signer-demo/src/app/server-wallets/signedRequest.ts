import { keccak256, toHex } from "viem";

/**
 * What the account signs to authorize one request to the backend: a digest of
 * the request body, and the Unix time in milliseconds the signature stops
 * counting.
 */
export function requestMessage(payload: object, expires: number) {
  return `server-wallet:${keccak256(toHex(JSON.stringify(payload)))}:${expires}`;
}
