"use client";

import {
  formatSol,
  useSolanaBalance,
  useSolanaRpc,
  useSolanaTokenBalances,
  useZeroDevWalletKit,
} from "@zerodev/wallet-react-ui";
import { AlertCircle, Droplets, RefreshCw } from "lucide-react";
import { cn } from "../lib/utils";

const shorten = (value: string) =>
  value.length > 16 ? `${value.slice(0, 6)}…${value.slice(-6)}` : value;

/**
 * The kit's Solana network model and reads, on the connected wallet: switch
 * the app's cluster among the declared networks, read the SOL and token
 * balances over that cluster's endpoint. Signing lives in the Sign card;
 * this one covers `chain`, `networks`, `switchChain`, `useSolanaBalance`,
 * `useSolanaTokenBalances`, and `useSolanaRpc` for the endpoint shown.
 */
export function SolanaNetworkTest() {
  // The dashboard owns the Solana restore; this only reads the slot.
  const solana = useZeroDevWalletKit({ namespace: "solana", reconnectOnMount: false });
  const rpc = useSolanaRpc();
  const balance = useSolanaBalance();
  const tokens = useSolanaTokenBalances();
  const onDevnet = solana.chain === "solana:devnet";

  return (
    <div className="space-y-6" data-testid="solana-network-card">
      <div>
        <h2 className="text-lg font-semibold text-gray-900">Solana network</h2>
        <p className="text-sm text-gray-500 mt-1">
          The app&apos;s cluster, and the connected wallet&apos;s balances on it
        </p>
      </div>

      {/* Chain switch: the declared networks, the current one active */}
      <div>
        <label className="text-sm font-medium text-gray-700">Cluster</label>
        <div
          className="mt-2 grid gap-1 rounded-lg border border-gray-200 bg-gray-100 p-1"
          style={{ gridTemplateColumns: `repeat(${solana.networks.length}, minmax(0, 1fr))` }}
        >
          {solana.networks.map((network) => (
            <button
              key={network.chain}
              onClick={() => solana.switchChain(network.chain)}
              data-testid={`solana-chain-${network.chain}`}
              className={cn(
                "flex h-10 items-center justify-center rounded-md border px-3 text-sm font-semibold transition-all cursor-pointer",
                solana.chain === network.chain
                  ? "border-gray-200 bg-white text-gray-950 shadow-sm"
                  : "border-transparent text-gray-500 hover:bg-white hover:text-gray-800",
              )}
            >
              {network.name}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-gray-500 break-all">
          RPC: {rpc?.url ?? "none declared for this cluster"}
        </p>
      </div>

      {!solana.isConnected ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Connect a Solana wallet to read its balances.
        </p>
      ) : (
        <>
          {/* SOL */}
          <div className="rounded-lg border border-gray-200 bg-gray-50 p-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-medium uppercase tracking-wide text-gray-500">SOL balance</div>
                <div className="mt-1 text-2xl font-semibold text-gray-900" data-testid="solana-sol-balance">
                  {balance.data ? `${balance.data.sol} SOL` : balance.isLoading ? "…" : "—"}
                </div>
                {balance.data && (
                  <div className="text-xs text-gray-500">{balance.data.lamports.toString()} lamports</div>
                )}
              </div>
              <button
                onClick={() => void balance.refetch()}
                disabled={balance.isFetching}
                title="Refetch"
                className="cursor-pointer rounded-md border border-gray-200 bg-white p-2 text-gray-600 hover:text-gray-900 disabled:opacity-60"
              >
                <RefreshCw className={cn("h-4 w-4", balance.isFetching && "animate-spin")} />
              </button>
            </div>
            {balance.error && (
              <p className="mt-3 flex items-start gap-2 text-sm text-red-600">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                {balance.error.message}
              </p>
            )}
            {solana.connection && !solana.connection.chains.includes(solana.chain) && (
              <p className="mt-3 text-xs text-amber-700">
                The connected account does not list {solana.chain}; signing on it would be refused.
              </p>
            )}
          </div>

          {/* Where devnet SOL comes from: public devnet no longer airdrops
              over RPC, the faucet site does. */}
          {onDevnet && (
            <a
              href="https://faucet.solana.com"
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-10 items-center gap-2 rounded-md border border-gray-200 bg-white px-4 text-sm font-semibold text-gray-800 hover:bg-gray-50"
            >
              <Droplets className="h-4 w-4" />
              Get devnet SOL at faucet.solana.com
            </a>
          )}

          {/* Tokens */}
          <div>
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium text-gray-700">Token balances</label>
              <button
                onClick={() => void tokens.refetch()}
                disabled={tokens.isFetching}
                className="text-sm text-blue-500 hover:text-blue-700 font-medium flex items-center gap-1 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={cn("h-3.5 w-3.5", tokens.isFetching && "animate-spin")} />
                Refetch
              </button>
            </div>
            {tokens.error ? (
              <p className="mt-2 text-sm text-red-600">{tokens.error.message}</p>
            ) : tokens.data === undefined ? (
              <p className="mt-2 text-sm text-gray-500">{tokens.isLoading ? "Loading…" : "—"}</p>
            ) : tokens.data.length === 0 ? (
              <p className="mt-2 text-sm text-gray-500">No token accounts on this cluster.</p>
            ) : (
              <ul className="mt-2 divide-y divide-gray-200 rounded-lg border border-gray-200" data-testid="solana-token-balances">
                {tokens.data.map((token) => (
                  <li key={token.tokenAccount} className="flex items-center justify-between px-3 py-2 text-sm">
                    <div className="min-w-0">
                      <div className="font-mono text-xs text-gray-700" title={token.mint}>
                        {shorten(token.mint)}
                      </div>
                      <div className="text-[11px] text-gray-500">
                        {token.program === "token-2022" ? "Token-2022" : "Token"} · {token.decimals} decimals
                      </div>
                    </div>
                    <div className="font-semibold text-gray-900">{token.uiAmount}</div>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-xs text-gray-500">
              Mint, amount and program come from the node; symbols and logos need a token list, which the kit does not ship.
            </p>
          </div>

          <p className="text-xs text-gray-500">
            For reference, 1 SOL is {formatSol(1_000_000_000n)} SOL and the public endpoint rate-limits; set your own
            <code className="mx-1 rounded bg-gray-100 px-1">rpcUrl</code>for production.
          </p>
        </>
      )}
    </div>
  );
}
