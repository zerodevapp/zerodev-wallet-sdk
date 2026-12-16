import { NextResponse } from "next/server";
import { qstashClient } from "../qstash";
import { withJsonErrors } from "../../backend/api";

/** Delivers a waiting message immediately instead of at its delay. */
export const POST = withJsonErrors(async (request: Request) => {
  const { messageId } = (await request.json()) as { messageId?: string };
  if (!messageId) return NextResponse.json({ error: "messageId required" }, { status: 400 });
  await qstashClient().messages.runNow(messageId);
  return NextResponse.json({ ok: true });
});
