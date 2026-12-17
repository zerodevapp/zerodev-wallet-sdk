import "server-only";

import { Client, Receiver } from "@upstash/qstash";
import type { Sent } from "../agent";
import type { ExecuteRequest } from "../backend/agentExecute";
import { requiredEnv as env } from "../backend/api";

/** Tags the batch transfers the agent sends after a delay, so the jobs view can find them without storing ids. */
export const SERVER_WALLET_LABEL = "server-wallet-batch";

export function qstashClient() {
  return new Client({ token: env("QSTASH_TOKEN") });
}

export function qstashReceiver() {
  return new Receiver({
    currentSigningKey: env("QSTASH_CURRENT_SIGNING_KEY"),
    nextSigningKey: env("QSTASH_NEXT_SIGNING_KEY"),
  });
}

/** Public URL QStash delivers to. Localhost is unreachable for it; use a tunnel or a deployment. */
export function receiveUrl(path: string) {
  return `${env("QSTASH_RECEIVE_URL").replace(/\/+$/, "")}${path}`;
}

export type JobRow<T> = {
  messageId: string;
  /** The message body as published, as far as it parses */
  body: Partial<T>;
  scheduledFor?: number;
  /** Latest state QStash logged: CREATED, ACTIVE, DELIVERED, RETRY, ERROR, FAILED, CANCELED */
  state: string;
  deliveredAt?: number;
  error?: string;
};

/** Folds QStash's log entries for one label into one row per message, newest schedule first. */
export async function listJobs<T extends { scheduledFor?: number }>(label: string): Promise<JobRow<T>[]> {
  const { logs } = await qstashClient().logs({ count: 200, filter: { label } });

  const jobs = new Map<string, JobRow<T>>();
  const lastTime = new Map<string, number>();
  for (const log of logs) {
    const parsed = parseBody<T>(log.body);
    const job = jobs.get(log.messageId) ?? {
      messageId: log.messageId,
      body: parsed,
      scheduledFor: parsed.scheduledFor ?? log.nextDeliveryTime,
      state: log.state,
    };
    if (Object.keys(job.body).length === 0) job.body = parsed;
    if (job.scheduledFor === undefined) job.scheduledFor = parsed.scheduledFor ?? log.nextDeliveryTime;
    // Entries arrive in no fixed order; the newest one decides the state.
    if (log.time >= (lastTime.get(log.messageId) ?? 0)) {
      job.state = log.state;
      lastTime.set(log.messageId, log.time);
      if (log.error) job.error = log.error;
    }
    if (log.state === "DELIVERED") job.deliveredAt = log.time;
    jobs.set(log.messageId, job);
  }

  return [...jobs.values()].sort((a, b) => (b.scheduledFor ?? 0) - (a.scheduledFor ?? 0));
}

function parseBody<T>(body: string | undefined): Partial<T> {
  if (!body) return {};
  for (const text of [body, safeAtob(body)]) {
    try {
      return JSON.parse(text) as T;
    } catch {}
  }
  return {};
}

function safeAtob(s: string) {
  try {
    return Buffer.from(s, "base64").toString("utf8");
  } catch {
    return "";
  }
}

/** An ExecuteRequest QStash holds for the delay, plus what the history shows. */
export type ScheduledBatch = ExecuteRequest & {
  /** Unix millis the batch was asked to be sent at */
  scheduledFor: number;
  /** One line for the history table, written by the client */
  summary: string;
  /** Groups the repetitions of one schedule */
  batchId: string;
  /** 1-based position in the group, and the group size */
  repetition: number;
  repetitions: number;
};

/**
 * What happened when QStash delivered a scheduled batch, by message id. QStash
 * logs the delivery state but not our response, so the tx hash lives here.
 * Process memory only: a restart forgets it, the dev terminal still has it.
 * On globalThis because next dev may load this module once per route.
 */
export type Outcome = { sent?: Sent; error?: string; at: number };
const outcomes: Map<string, Outcome> = ((globalThis as { __serverWalletOutcomes?: Map<string, Outcome> }).__serverWalletOutcomes ??= new Map());

export function recordOutcome(messageId: string, outcome: Omit<Outcome, "at">) {
  outcomes.set(messageId, { ...outcome, at: Date.now() });
}

export function getOutcome(messageId: string): Outcome | undefined {
  return outcomes.get(messageId);
}
