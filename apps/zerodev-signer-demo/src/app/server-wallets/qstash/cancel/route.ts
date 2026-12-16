import { NextResponse } from "next/server";
import { qstashClient } from "../qstash";
import { withJsonErrors } from "../../backend/api";

/** Cancels a message that has not been delivered yet. */
export const POST = withJsonErrors(async (request: Request) => {
  const { messageId } = (await request.json()) as { messageId?: string };
  if (!messageId) return NextResponse.json({ error: "messageId required" }, { status: 400 });
  await qstashClient().messages.cancel(messageId);
  return NextResponse.json({ ok: true });
});
