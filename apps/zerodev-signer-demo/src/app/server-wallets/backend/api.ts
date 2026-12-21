import "server-only";

import { NextResponse } from "next/server";

/**
 * Runs a route handler and turns any throw into a JSON error with the message,
 * so the page can show it. An upstream HTTP failure carries its status.
 */
export function withJsonErrors(handler: (request: Request) => Promise<Response>) {
  return async (request: Request) => {
    try {
      return await handler(request);
    } catch (error) {
      const status = typeof (error as { status?: unknown })?.status === "number" ? (error as { status: number }).status : 500;
      const message = error instanceof Error ? error.message : String(error);
      console.error("[api] route failed", { url: request.url, status, message });
      return NextResponse.json({ error: message }, { status });
    }
  };
}

/** Reads a required env var, naming it in the error so the page says what is missing. */
export function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set; add it to apps/zerodev-signer-demo/.env.local`);
  return value;
}
