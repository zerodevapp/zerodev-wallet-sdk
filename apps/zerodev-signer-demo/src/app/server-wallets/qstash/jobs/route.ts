import { NextResponse } from "next/server";
import { withJsonErrors } from "../../backend/api";
import { getOutcome, SERVER_WALLET_LABEL, listJobs, type ScheduledBatch } from "../qstash";

export const dynamic = "force-dynamic";

export type BatchJob = {
  messageId: string;
  summary: string;
  chainId?: number;
  batchId?: string;
  repetition?: number;
  repetitions?: number;
  scheduledFor?: number;
  /** Latest state QStash logged: CREATED, ACTIVE, DELIVERED, RETRY, ERROR, FAILED, CANCELED */
  state: string;
  deliveredAt?: number;
  error?: string;
};

/** One row per scheduled batch: QStash's delivery state plus this process's record of a failed send. */
export const GET = withJsonErrors(async () => {
  const rows = await listJobs<ScheduledBatch>(SERVER_WALLET_LABEL);
  const jobs: BatchJob[] = rows.map(({ body, ...row }) => {
    const outcome = getOutcome(row.messageId);
    return {
      ...row,
      summary: body.summary ?? "",
      chainId: body.chainId,
      batchId: body.batchId,
      repetition: body.repetition,
      repetitions: body.repetitions,
      error: outcome?.error ?? row.error,
    };
  });
  return NextResponse.json({ jobs, now: Date.now() });
});
