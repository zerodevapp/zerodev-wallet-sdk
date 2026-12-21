"use client";

import { AlertCircle, Ban, Check, Clock, ExternalLink, Hourglass, Loader2, type LucideIcon, Play, RefreshCw, X } from "lucide-react";
import { ErrorBox, linkChipClass, smallButtonClass } from "../../components/earn/ui";
import { cn } from "../../lib/utils";
import { demoChain } from "../demoChains";
import type { BatchJob } from "./jobs/route";

const WAITING = "border-amber-100 bg-amber-50 text-amber-700";
const FAILED = "border-red-100 bg-red-50 text-red-700";
const NEUTRAL = "border-gray-200 bg-gray-50 text-gray-600";

/** Pill colour and icon for each delivery state QStash reports. */
const STATE_STYLE: Record<string, { tone: string; Icon: LucideIcon }> = {
  CREATED: { tone: WAITING, Icon: Hourglass },
  RETRY: { tone: WAITING, Icon: Hourglass },
  ACTIVE: { tone: "border-blue-100 bg-blue-50 text-blue-700", Icon: Loader2 },
  DELIVERED: { tone: "border-green-100 bg-green-50 text-green-700", Icon: Check },
  ERROR: { tone: FAILED, Icon: AlertCircle },
  FAILED: { tone: FAILED, Icon: AlertCircle },
  CANCELED: { tone: NEUTRAL, Icon: Ban },
};

/** Time of day, with the date in front when it is not today. */
function formatWhen(ms: number, now: number) {
  const date = new Date(ms);
  const time = date.toLocaleTimeString();
  return date.toDateString() === new Date(now).toDateString()
    ? time
    : `${date.toLocaleDateString(undefined, { month: "short", day: "numeric" })}, ${time}`;
}

function formatWait(seconds: number) {
  return seconds >= 60 ? `${Math.floor(seconds / 60)}m ${seconds % 60}s` : `${seconds}s`;
}

/** The sends the server wallet holds or has made, newest schedule first. */
export function ScheduledJobs({
  jobs,
  now,
  busy,
  error,
  onRefresh,
  onRunNow,
  onCancel,
}: {
  jobs: BatchJob[];
  /** The backend's clock, so a countdown does not depend on this device's. */
  now: number;
  /** A run-now or cancel request is in flight. */
  busy: boolean;
  error: string | null;
  onRefresh: () => void;
  onRunNow: (messageId: string) => void;
  onCancel: (messageId: string) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-gray-900">
          Scheduled via server wallet
          <span className="rounded-full border border-gray-200 bg-gray-50 px-2 py-0.5 font-mono text-xs font-normal text-gray-700">
            {jobs.length}
          </span>
        </h3>
        <button
          type="button"
          onClick={onRefresh}
          disabled={busy}
          className="p-1.5 text-gray-400 transition-colors hover:text-gray-700 disabled:opacity-50 cursor-pointer"
          title="Refresh"
          aria-label="Refresh"
        >
          <RefreshCw className="h-4 w-4" />
        </button>
      </div>
      {error && <ErrorBox title="Request failed">{error}</ErrorBox>}
      {jobs.length === 0 ? (
        <p className="rounded-lg border border-gray-200 bg-white px-3 py-4 text-center text-sm text-gray-500">Nothing scheduled yet.</p>
      ) : (
        <ul className="flex max-h-[420px] flex-col gap-2 overflow-y-auto">
          {jobs.map((job) => (
            <JobRow key={job.messageId} job={job} now={now} busy={busy} onRunNow={onRunNow} onCancel={onCancel} />
          ))}
        </ul>
      )}
    </div>
  );
}

function JobRow({
  job,
  now,
  busy,
  onRunNow,
  onCancel,
}: {
  job: BatchJob;
  now: number;
  busy: boolean;
  onRunNow: (messageId: string) => void;
  onCancel: (messageId: string) => void;
}) {
  const pending = job.state === "CREATED" || job.state === "RETRY";
  const wait = job.scheduledFor ? Math.max(0, Math.round((job.scheduledFor - now) / 1000)) : 0;
  const chain = demoChain(job.chainId)?.chain;
  const style = STATE_STYLE[job.state];

  return (
    <li className="rounded-lg border border-gray-200 bg-white p-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="min-w-0 grow basis-48">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-sm font-semibold text-gray-900" title={job.summary}>
              {job.summary || job.messageId.slice(0, 8)}
            </span>
            <span
              className={cn(
                "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold",
                style?.tone ?? NEUTRAL,
              )}
            >
              {style && <style.Icon className={cn("h-3 w-3", job.state === "ACTIVE" && "animate-spin")} />}
              {job.state}
            </span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-gray-500">
            {job.scheduledFor !== undefined && (
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3" />
                {formatWhen(job.scheduledFor, now)}
              </span>
            )}
            {pending && (
              <>
                <span aria-hidden>·</span>
                <span className="font-semibold text-amber-700">{wait > 0 ? `in ${formatWait(wait)}` : "due"}</span>
              </>
            )}
            {chain && (
              <>
                <span aria-hidden>·</span>
                <span>{chain.name}</span>
              </>
            )}
            {!job.sent && !job.error && job.state === "DELIVERED" && (
              <>
                <span aria-hidden>·</span>
                <span title="The backend has restarted since; the dev terminal has the hash">hash not kept</span>
              </>
            )}
          </div>
        </div>
        {pending && (
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => onRunNow(job.messageId)}
              disabled={busy}
              className={smallButtonClass}
              title="Send now instead of at the scheduled time"
            >
              <Play className="h-3 w-3" />
              Run now
            </button>
            <button
              type="button"
              onClick={() => onCancel(job.messageId)}
              disabled={busy}
              className={cn(smallButtonClass, "hover:border-red-200 hover:bg-red-50 hover:text-red-700")}
              title="Cancel this send"
            >
              <X className="h-3 w-3" />
              Cancel
            </button>
          </div>
        )}
        {job.sent && (
          <a
            href={`${chain?.blockExplorers?.default.url}/tx/${job.sent.txHash}`}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(linkChipClass, "shrink-0 font-mono", !job.sent.success && "border-red-200 text-red-700 hover:bg-red-50")}
            title={job.sent.success ? "View the transaction" : "The transaction was included but reverted"}
          >
            <ExternalLink className="h-3 w-3" />
            {!job.sent.success && "reverted "}
            {job.sent.txHash.slice(0, 10)}…
          </a>
        )}
      </div>

      {!job.sent && job.error && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-red-700">
          <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />
          <span className="min-w-0 break-words">{job.error}</span>
        </p>
      )}
    </li>
  );
}
