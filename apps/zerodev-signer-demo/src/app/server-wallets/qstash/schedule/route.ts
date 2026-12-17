import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { requireAccountSignature } from "../../backend/accountSignature";
import { parseExecuteRequest } from "../../backend/agentExecute";
import { withJsonErrors } from "../../backend/api";
import { SERVER_WALLET_LABEL, qstashClient, receiveUrl, type ScheduledBatch } from "../qstash";

export const dynamic = "force-dynamic";

const MAX_REPETITIONS = 3;

/**
 * Hands the approval and calls to QStash once per repetition, each held for
 * `delaySeconds` longer than the one before, then posted to the receive route.
 * Delivered once each, no retries, so a slow or failed send is never sent twice.
 */
export const POST = withJsonErrors(async (request: Request) => {
  const body = (await request.json()) as { delaySeconds?: unknown; repetitions?: unknown; summary?: unknown };
  const execute = parseExecuteRequest(body);
  await requireAccountSignature(body, execute);
  const delay = Number(body.delaySeconds);
  if (!Number.isInteger(delay) || delay < 1 || delay > 7 * 24 * 3600) {
    return NextResponse.json({ error: "delaySeconds must be an integer between 1 and 7 days" }, { status: 400 });
  }
  const repetitions = body.repetitions === undefined ? 1 : Number(body.repetitions);
  if (!Number.isInteger(repetitions) || repetitions < 1 || repetitions > MAX_REPETITIONS) {
    return NextResponse.json({ error: `repetitions must be an integer between 1 and ${MAX_REPETITIONS}` }, { status: 400 });
  }
  const summary = typeof body.summary === "string" ? body.summary.slice(0, 80) : "";

  const batchId = randomUUID();
  const now = Date.now();
  const scheduled: { messageId: string; scheduledFor: number }[] = [];
  for (let repetition = 1; repetition <= repetitions; repetition++) {
    const message: ScheduledBatch = {
      ...execute,
      scheduledFor: now + delay * repetition * 1000,
      summary: repetitions > 1 ? `${summary} (${repetition}/${repetitions})` : summary,
      batchId,
      repetition,
      repetitions,
    };
    const { messageId } = await qstashClient().publishJSON({
      url: receiveUrl("/server-wallets/qstash/receive"),
      body: message,
      delay: delay * repetition,
      label: SERVER_WALLET_LABEL,
      retries: 0,
    });
    scheduled.push({ messageId, scheduledFor: message.scheduledFor });
  }
  console.log("[server-wallet] scheduled", {
    batchId,
    repetitions,
    everySeconds: delay,
    sendsAt: scheduled.map((s) => new Date(s.scheduledFor).toISOString()),
    chainId: execute.chainId,
    calls: execute.calls.length,
    summary,
  });
  return NextResponse.json({ batchId, scheduled });
});
