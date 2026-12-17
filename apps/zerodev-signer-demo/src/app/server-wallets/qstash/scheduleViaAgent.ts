import type { Config } from "wagmi";
import { type AgentCall, signRequest } from "../agent";
import { readJson } from "../readJson";

export type Scheduled = { messageId: string; scheduledFor: number };
export type ScheduledRun = { batchId: string; scheduled: Scheduled[] };

/**
 * Same as `sendViaAgent`, later: the backend queues the approval and calls once
 * per repetition, `delaySeconds` apart, and sends each when its time comes.
 */
export async function scheduleViaAgent({
  config,
  approval,
  chainId,
  calls,
  delaySeconds,
  repetitions,
  summary,
}: {
  config: Config;
  approval: string;
  chainId: number;
  calls: AgentCall[];
  delaySeconds: number;
  repetitions: number;
  summary: string;
}): Promise<ScheduledRun> {
  const res = await fetch("/server-wallets/qstash/schedule", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(await signRequest(config, { approval, chainId, calls, delaySeconds, repetitions, summary })),
  });
  const data = await readJson<ScheduledRun>(res);
  if (!res.ok || !data.scheduled?.length) throw new Error(data.error ?? `schedule failed (${res.status})`);
  return data;
}
