/**
 * The payloads a stamp signs when the KMS checks it against the request.
 * Each one names the method, path and query, so the KMS refuses the stamp on
 * any other request. Mirrors `GetStampedBytes` and `PostStampedBytes` in
 * doorway-kms.
 *
 * The KMS verifies the signature over canonical JSON with sorted keys, and
 * `JSON.stringify` keeps insertion order, so the key order in these literals
 * is part of the format.
 */

export function pathWithQuery(baseUrl: string, path: string): string {
  const { pathname, search } = new URL(`${baseUrl}/${path}`)
  return pathname + search
}

export function boundGetPayload(path: string, timestamp: number): string {
  return JSON.stringify({ method: 'GET', path, timestamp })
}

export function boundPostPayload(path: string, body: string): string {
  return JSON.stringify({ body, method: 'POST', path })
}
