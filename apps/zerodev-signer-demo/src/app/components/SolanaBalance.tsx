"use client";

import { useSolanaBalance, useZeroDevWalletKit } from "@zerodev/wallet-react-ui";
import { AlertCircle, RefreshCw } from "lucide-react";
import { cn } from "../lib/utils";

/**
 * The connected Solana account's SOL balance on the app's cluster, beside
 * the EVM balance in the wallet card and shaped like it: amount, unit,
 * refresh, and a pill switch underneath. The pills switch the cluster
 * (`kit.solana.switchChain`), as the EVM side has its chain selector; the
 * balance follows, since `useSolanaBalance` is keyed on the endpoint.
 */
export function SolanaBalance() {
  // The dashboard owns the Solana restore; this only reads the slot.
  const solana = useZeroDevWalletKit({ namespace: "solana", reconnectOnMount: false });
  const balance = useSolanaBalance();
  const amount = balance.data
    ? Number.parseFloat(balance.data.sol).toFixed(4)
    : balance.isLoading
      ? "…"
      : "—";

  return (
    <div className="flex flex-col items-center gap-3 text-center" data-testid="solana-balance">
      <div className="flex items-center justify-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-full border border-[var(--border-warm)] bg-white shadow-sm">
          <SolIcon />
        </span>
        <div className="flex items-baseline gap-2">
          <span
            className="font-[var(--font-dm-sans)] text-3xl font-bold leading-none text-[var(--ink)]"
            title={balance.data ? `${balance.data.lamports.toString()} lamports` : undefined}
          >
            {amount}
          </span>
          <span className="text-lg font-medium text-[var(--muted)]">SOL</span>
        </div>
        <button
          type="button"
          onClick={() => void balance.refetch()}
          disabled={balance.isFetching}
          className="grid h-9 w-9 place-items-center rounded-full border border-[var(--border-warm)] bg-white text-[#423a32] transition-colors hover:bg-[var(--surface-warm)] hover:text-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-60"
          title="Refresh SOL balance"
        >
          <RefreshCw className={cn("h-4 w-4", balance.isFetching && "animate-spin")} />
        </button>
      </div>
      <div
        className="grid gap-1 rounded-full border border-[var(--border-warm)] bg-[var(--surface-warm)] p-1"
        style={{ gridTemplateColumns: `repeat(${solana.networks.length}, minmax(0, 1fr))` }}
      >
        {solana.networks.map((network) => (
          <button
            key={network.chain}
            type="button"
            onClick={() => solana.switchChain(network.chain)}
            data-testid={`solana-chain-${network.chain}`}
            title={network.rpcUrl ?? "no RPC declared"}
            className={cn(
              "h-7 rounded-full px-3 text-xs font-semibold transition-colors cursor-pointer",
              solana.chain === network.chain
                ? "bg-white text-[var(--ink)] shadow-sm"
                : "text-[var(--muted)] hover:text-[var(--ink)]",
            )}
          >
            {network.name}
          </button>
        ))}
      </div>
      {balance.error && (
        <p className="flex items-start gap-1.5 text-xs text-red-600">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {balance.error.message}
        </p>
      )}
    </div>
  );
}

function SolIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
      <defs>
        <linearGradient id="sol-g" x1="0" y1="24" x2="24" y2="0">
          <stop offset="0" stopColor="#9945FF" />
          <stop offset="1" stopColor="#14F195" />
        </linearGradient>
      </defs>
      <path fill="url(#sol-g)" d="M5.6 15.9a.6.6 0 0 1 .43-.18h14.5c.27 0 .4.32.21.5l-2.86 2.6a.6.6 0 0 1-.43.18H3c-.27 0-.4-.32-.21-.5l2.81-2.6Zm0-10.4a.6.6 0 0 1 .43-.18h14.5c.27 0 .4.32.21.5l-2.86 2.6a.6.6 0 0 1-.43.18H3c-.27 0-.4-.32-.21-.5l2.81-2.6Zm12.28 5.17a.6.6 0 0 0-.43-.18H2.95c-.27 0-.4.32-.21.5l2.86 2.6a.6.6 0 0 0 .43.18h14.5c.27 0 .4-.32.21-.5l-2.86-2.6Z" />
    </svg>
  );
}
