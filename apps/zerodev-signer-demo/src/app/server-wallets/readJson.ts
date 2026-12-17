/** Reads a fetch response as JSON, tolerating empty or non-JSON bodies. Client-safe. */
export async function readJson<T>(res: Response): Promise<T & { error?: string }> {
  const text = await res.text();
  try {
    return text ? (JSON.parse(text) as T & { error?: string }) : ({} as T & { error?: string });
  } catch {
    return { error: text || `HTTP ${res.status}` } as T & { error?: string };
  }
}
