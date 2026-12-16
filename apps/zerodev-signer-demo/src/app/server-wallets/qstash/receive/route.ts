import { NextResponse } from "next/server";
import { executeCalls, parseExecuteRequest } from "../../backend/agentExecute";
import { withJsonErrors } from "../../backend/api";
import { qstashReceiver, receiveUrl, recordOutcome, type ScheduledBatch } from "../qstash";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Where QStash delivers a scheduled batch after its delay. The signature check
 * is what stops anyone else from triggering the agent; the body is the same
 * approval and calls the client handed to the schedule route.
 */
export const POST = withJsonErrors(async (request: Request) => {
  const text = await request.text();
  const signature = request.headers.get("upstash-signature") ?? "";
  const valid = await qstashReceiver()
    .verify({ signature, body: text, url: receiveUrl("/server-wallets/qstash/receive") })
    .catch(() => false);
  if (!valid) return NextResponse.json({ error: "invalid QStash signature" }, { status: 401 });

  const messageId = request.headers.get("upstash-message-id") ?? "";
  const message = JSON.parse(text) as ScheduledBatch;
  console.log("[server-wallet] qstash delivered", {
    messageId,
    batchId: message.batchId,
    repetition: `${message.repetition}/${message.repetitions}`,
    summary: message.summary,
    scheduledFor: new Date(message.scheduledFor).toISOString(),
    lateMs: Date.now() - message.scheduledFor,
  });

  try {
    const sent = await executeCalls(parseExecuteRequest(message));
    recordOutcome(messageId, { sent });
    return NextResponse.json(sent);
  } catch (error) {
    recordOutcome(messageId, { error: error instanceof Error ? error.message : String(error) });
    // withJsonErrors answers non-2xx, which QStash logs as the failure; retries are off.
    throw error;
  }
});
