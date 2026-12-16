"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { Send, Sparkles, AlertCircle, Loader2, Check, ExternalLink, RefreshCw, Plus, Trash2, Play, X } from "lucide-react";
import { CallPolicyVersion, ParamCondition, toCallPolicy } from "@zerodev/permissions/policies";
import type { BatchJob } from "../server-wallets/qstash/jobs/route";
import type { Policy } from "@zerodev/permissions";
import { type AgentCall, fetchSigner, grantPermission, sendViaAgent, type Sent } from "../server-wallets/agent";
import { scheduleViaAgent, type ScheduledRun } from "../server-wallets/qstash/scheduleViaAgent";
import { demoChain } from "../server-wallets/demoChains";
import { readJson } from "../server-wallets/readJson";
import { cn } from "../lib/utils";
import {
  type Address,
  encodeFunctionData,
  formatEther,
  formatUnits,
  parseEther,
  parseAbi,
  parseEventLogs,
  parseUnits,
  zeroAddress,
  isAddress,
} from "viem";
import { sepolia } from "wagmi/chains";
import { useAccount, useConfig, useSendCalls, useWriteContract, usePublicClient } from "wagmi";
import { waitForCallsStatus } from "@wagmi/core";

type TransactionMode = "send-eth" | "mint-nft";
type BatchAsset = "ETH" | "USDC";
type BatchRecipient = {
  id: number
  address: string
  percent: number
};

// Per-chain NFT contract addresses
const NFT_CONTRACTS: Record<number, `0x${string}`> = {
  [sepolia.id]: "0x34bE7f35132E97915633BC1fc020364EA5134863",
  [421614]: "0x4eae0b2130d5c3be154ebc851cd1dc0cc694b808", // Arbitrum Sepolia
};

const NFT_CONTRACT_ABI = parseAbi([
  "event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)",
  "function mint(address _to) public",
  "function balanceOf(address owner) external view returns (uint256 balance)",
]);

const USDC_CONTRACTS: Record<number, `0x${string}`> = {
  [sepolia.id]: "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238",
  [421614]: "0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d",
};

const ERC20_TRANSFER_ABI = parseAbi([
  "function transfer(address to, uint256 amount) returns (bool)",
  "function balanceOf(address owner) external view returns (uint256 balance)",
]);

const defaultBatchRecipients: BatchRecipient[] = [
  { id: 1, address: "0x1111111111111111111111111111111111111111", percent: 50 },
  { id: 2, address: "0x2222222222222222222222222222222222222222", percent: 50 },
];

const defaultRecipientAddresses = [
  "0x1111111111111111111111111111111111111111",
  "0x2222222222222222222222222222222222222222",
  "0x3333333333333333333333333333333333333333",
  "0x4444444444444444444444444444444444444444",
];

const JOBS_POLL_MS = 2000;

/** Delay choices for the server wallet; 0 sends right away. */
const DELAY_OPTIONS = [
  { seconds: 0, label: "Instant" },
  { seconds: 15, label: "15 seconds" },
  { seconds: 60, label: "1 minute" },
  { seconds: 300, label: "5 minutes" },
] as const;

/** How many times the batch is sent, one frequency interval apart. */
const REPETITION_OPTIONS = [1, 2, 3] as const;

/** How long an approval outlives its last send. Covers a late delivery and the wait for a block. */
const APPROVAL_MARGIN_SECONDS = 10 * 60;

function formatTime(ms?: number) {
  return ms ? new Date(ms).toLocaleTimeString() : "";
}

export function SendTransactionTest({
  mode: fixedMode,
  batchAsset: controlledBatchAsset,
  onBatchAssetChange,
  onGaslessTransaction,
}: {
  mode?: TransactionMode
  batchAsset?: BatchAsset
  onBatchAssetChange?: (asset: BatchAsset) => void
  onGaslessTransaction?: () => void
}) {
  const [internalMode, setInternalMode] = useState<TransactionMode>("mint-nft");
  const mode = fixedMode ?? internalMode;
  const [internalBatchAsset, setInternalBatchAsset] = useState<BatchAsset>("ETH");
  const batchAsset = controlledBatchAsset ?? internalBatchAsset;
  const [amount, setAmount] = useState<string>("0");
  const [hasEditedAmount, setHasEditedAmount] = useState(false);
  const [batchRecipients, setBatchRecipients] = useState<BatchRecipient[]>(defaultBatchRecipients);
  const [walletBalance, setWalletBalance] = useState<bigint>(BigInt(0));
  const [usdcBalance, setUsdcBalance] = useState<bigint>(BigInt(0));
  const [batchTxHashes, setBatchTxHashes] = useState<`0x${string}`[]>([]);
  const [showFaucetCopiedHint, setShowFaucetCopiedHint] = useState(false);
  const [error, setError] = useState<string>("");
  const [nftBalance, setNftBalance] = useState<string>("0");
  const [mintedTokenId, setMintedTokenId] = useState<string | null>(null);
  const [loadingBalance, setLoadingBalance] = useState(false);
  // Covers both the sendCalls mutation and the subsequent wait for the bundle
  // receipt so the submit button stays in its loading state end to end.
  const [isBatchSubmitting, setIsBatchSubmitting] = useState(false);
  // Server wallet mode: the backend's agent sends the batch under a permission
  // this wallet grants for exactly these transfers.
  const [viaAgent, setViaAgent] = useState(false);
  const [agentStep, setAgentStep] = useState<"signer" | "grant" | "send" | null>(null);
  const [agentSent, setAgentSent] = useState<Sent | null>(null);
  // A mint the agent sent; wagmi's mintTxHash only covers the wallet's own mints.
  const [agentMintTxHash, setAgentMintTxHash] = useState<`0x${string}` | null>(null);
  // Delay before the agent sends; 0 sends right away, anything else is queued.
  const [delaySeconds, setDelaySeconds] = useState<number>(0);
  const [scheduled, setScheduled] = useState<ScheduledRun | null>(null);
  // Sends per schedule; an instant send is always one.
  const [repetitions, setRepetitions] = useState<number>(1);
  // Scheduled batches, read from QStash's logs plus the backend's record of each send.
  const [jobs, setJobs] = useState<BatchJob[]>([]);
  const [jobsNow, setJobsNow] = useState(() => Date.now());
  const [jobsError, setJobsError] = useState<string | null>(null);
  const [jobsBusy, setJobsBusy] = useState(false);

  // Wagmi hooks
  const { address, isConnected, chain, connector } = useAccount();
  const publicClient = usePublicClient({chainId: chain?.id});
  const config = useConfig();
  const { sendCallsAsync, error: sendCallsError, reset: resetSendCalls } = useSendCalls();
  const { writeContract, isPending: isMinting, data: mintTxHash, error: mintError, reset: resetMint } = useWriteContract();

  const loading = isBatchSubmitting || isMinting || agentStep !== null;
  const nftContractAddress = chain?.id ? NFT_CONTRACTS[chain.id] : undefined;
  const usdcContractAddress = chain?.id ? USDC_CONTRACTS[chain.id] : undefined;
  const countedTxHashes = useRef(new Set<string>());
  const mintResultTxHash = mintTxHash ?? agentMintTxHash ?? undefined;
  const successTxHash = mode === "send-eth" ? batchTxHashes[0] : mintResultTxHash;
  const explorerUrl = successTxHash
    ? `${chain?.blockExplorers?.default?.url}/tx/${successTxHash}`
    : undefined;
  const explorerBaseUrl = chain?.blockExplorers?.default?.url;
  const shortTxHash = successTxHash
    ? `${successTxHash.slice(0, 8)}...${successTxHash.slice(-6)}`
    : "";
  const transactionError = error || (mintError as unknown as { shortMessage?: string })?.shortMessage || (sendCallsError as unknown as { shortMessage?: string })?.shortMessage || mintError?.message || sendCallsError?.message;
  const totalSplitUnits = (() => {
    try {
      if (!amount || isNaN(Number(amount))) return BigInt(0);
      return batchAsset === "ETH" ? parseEther(amount || "0") : parseUnits(amount || "0", 6);
    } catch {
      return BigInt(0);
    }
  })();
  const totalPercent = batchRecipients.reduce((sum, item) => sum + item.percent, 0);
  const walletBalanceLabel = Number(formatEther(walletBalance)).toFixed(4);
  const usdcBalanceLabel = Number(formatUnits(usdcBalance, 6)).toFixed(2);
  const selectedBalance = batchAsset === "ETH" ? walletBalance : usdcBalance;
  const selectedBalanceLabel = batchAsset === "ETH" ? walletBalanceLabel : usdcBalanceLabel;
  const hasSelectedBalance = selectedBalance > BigInt(0);
  const showFundingHint = mode === "send-eth" && !hasSelectedBalance;
  const agentChain = demoChain(chain?.id);
  const scheduling = viaAgent && delaySeconds > 0;
  const effectiveRepetitions = scheduling ? repetitions : 1;
  const frequencyLabel = DELAY_OPTIONS.find((option) => option.seconds === delaySeconds)?.label ?? `${delaySeconds}s`;
  const agentStepLabel = { signer: "Fetching signer…", grant: "Granting permission…", send: scheduling ? "Scheduling…" : "Agent sending…" };

  const getSplitValue = (percent: number) => totalSplitUnits * BigInt(percent) / BigInt(100);

  const formatSplitValue = (percent: number) => {
    const value = batchAsset === "ETH"
      ? formatEther(getSplitValue(percent))
      : formatUnits(getSplitValue(percent), 6);
    return batchAsset === "ETH" ? Number(value).toFixed(4) : Number(value).toFixed(2);
  };

  const normalizePercents = (recipients: BatchRecipient[]) => {
    const total = recipients.reduce((sum, item) => sum + item.percent, 0);
    if (total === 100 || recipients.length === 0) return recipients;

    const diff = 100 - total;
    const index = recipients.findIndex((item) => item.percent + diff >= 0 && item.percent + diff <= 100);
    if (index === -1) return recipients;

    return recipients.map((item, itemIndex) => (
      itemIndex === index ? { ...item, percent: item.percent + diff } : item
    ));
  };

  const updateBatchPercent = (recipientId: number, nextPercent: number) => {
    setBatchRecipients((current) => {
      const clampedPercent = Math.max(0, Math.min(100, nextPercent));
      const target = current.find((item) => item.id === recipientId);
      if (!target) return current;

      const delta = clampedPercent - target.percent;
      const others = current.filter((item) => item.id !== recipientId);
      const othersTotal = others.reduce((sum, item) => sum + item.percent, 0);

      let remainingDelta = delta;
      const next = current.map((item) => {
        if (item.id === recipientId) return { ...item, percent: clampedPercent };
        if (othersTotal === 0 || remainingDelta === 0) return item;

        const share = Math.round(delta * (item.percent / othersTotal));
        const nextValue = Math.max(0, Math.min(100, item.percent - share));
        remainingDelta -= item.percent - nextValue;
        return { ...item, percent: nextValue };
      });

      if (remainingDelta === 0) return normalizePercents(next);

      return normalizePercents(next.map((item) => {
        if (item.id === recipientId) return item;
        if (remainingDelta > 0 && item.percent > 0) {
          const adjustment = Math.min(item.percent, remainingDelta);
          remainingDelta -= adjustment;
          return { ...item, percent: item.percent - adjustment };
        }
        if (remainingDelta < 0 && item.percent < 100) {
          const adjustment = Math.min(100 - item.percent, Math.abs(remainingDelta));
          remainingDelta += adjustment;
          return { ...item, percent: item.percent + adjustment };
        }
        return item;
      }));
    });
  };

  const updateBatchAddress = (recipientId: number, nextAddress: string) => {
    setBatchRecipients((current) => current.map((item) => (
      item.id === recipientId ? { ...item, address: nextAddress } : item
    )));
  };

  const addBatchRecipient = () => {
    if (batchRecipients.length >= 4) return;
    setBatchRecipients((current) => [
      ...current,
      { id: Date.now(), address: defaultRecipientAddresses[current.length] ?? defaultRecipientAddresses[0], percent: 0 },
    ]);
  };

  const removeBatchRecipient = (recipientId: number) => {
    setBatchRecipients((current) => {
      if (current.length <= 1) return current;
      const removed = current.find((item) => item.id === recipientId);
      const remaining = current.filter((item) => item.id !== recipientId);
      if (!removed || removed.percent === 0) return normalizePercents(remaining);

      const first = remaining[0];
      return normalizePercents(remaining.map((item) => (
        item.id === first.id ? { ...item, percent: item.percent + removed.percent } : item
      )));
    });
  };

  const handleAmountChange = (nextAmount: string) => {
    setHasEditedAmount(true);
    if (!/^\d*\.?\d*$/.test(nextAmount)) return;
    setAmount(nextAmount);
  };

  const handleBatchAssetChange = (asset: BatchAsset) => {
    onBatchAssetChange?.(asset);
    setInternalBatchAsset(asset);
    setHasEditedAmount(false);
    setBatchTxHashes([]);
    setError("");
    resetSendCalls();
  };

  const handleOpenFaucet = async () => {
    if (address) {
      await navigator.clipboard.writeText(address);
    }
    setShowFaucetCopiedHint(true);
    window.setTimeout(() => {
      window.open("https://faucet.circle.com/", "_blank", "noopener,noreferrer");
      setShowFaucetCopiedHint(false);
    }, 1200);
  };

  const refreshBalances = async () => {
    if (!address || !publicClient) return;
    try {
      const balance = await publicClient.getBalance({ address });
      setWalletBalance(balance);
      if (usdcContractAddress) {
        const tokenBalance = await publicClient.readContract({
          address: usdcContractAddress,
          abi: ERC20_TRANSFER_ABI,
          functionName: "balanceOf",
          args: [address],
        });
        setUsdcBalance(tokenBalance);
      } else {
        setUsdcBalance(BigInt(0));
      }
    } catch (err) {
      console.error("Failed to refresh balances:", err);
    }
  };

  // Fetch NFT balance
  const fetchNftBalance = async () => {
    if (!isConnected || !address || !nftContractAddress) return;

    setLoadingBalance(true);
    try {
      if (!publicClient) return;
      const balance = await publicClient?.readContract({
        address: nftContractAddress,
        abi: NFT_CONTRACT_ABI,
        functionName: "balanceOf",
        args: [address],
      });

      setNftBalance(balance.toString());
    } catch (err) {
      console.error("Failed to fetch NFT balance:", err);
    } finally {
      setLoadingBalance(false);
    }
  };

  // Fetch balance when switching to NFT mode or chain changes
  useEffect(() => {
    if (mode === "mint-nft" && isConnected) {
      fetchNftBalance();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, isConnected, publicClient]);

  useEffect(() => {
    const fetchWalletBalance = async () => {
      await refreshBalances();
    };

    void fetchWalletBalance();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address, chain, publicClient, usdcContractAddress]);

  // Poll balances so the batch form re-enables on its own as soon as funds
  // arrive (e.g. from the faucet) — otherwise the amount input stays disabled
  // until the user manually refreshes, even though the header balance updated.
  useEffect(() => {
    if (!isConnected) return;
    const interval = window.setInterval(() => {
      void refreshBalances();
    }, 10_000);
    return () => window.clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isConnected, address, chain, publicClient, usdcContractAddress]);

  useEffect(() => {
    if (mode !== "send-eth" || hasEditedAmount) return;
    setAmount(batchAsset === "ETH" ? formatEther(walletBalance) : formatUnits(usdcBalance, 6));
  }, [batchAsset, hasEditedAmount, mode, usdcBalance, walletBalance]);

  const refreshJobs = useCallback(async () => {
    const res = await fetch("/server-wallets/qstash/jobs", { cache: "no-store" }).catch((e: Error) => e);
    if (res instanceof Error) {
      setJobsError(res.message);
      return;
    }
    const data = await readJson<{ jobs?: BatchJob[]; now?: number }>(res);
    if (!res.ok) {
      setJobsError(data.error ?? `jobs request failed (${res.status})`);
      return;
    }
    setJobsError(null);
    setJobs(data.jobs ?? []);
    setJobsNow(data.now ?? Date.now());
  }, []);

  useEffect(() => {
    if (!viaAgent) return;
    void refreshJobs();
    const timer = window.setInterval(() => void refreshJobs(), JOBS_POLL_MS);
    return () => window.clearInterval(timer);
  }, [viaAgent, refreshJobs]);

  // Run now and cancel act on QStash directly; the routes are shared with the QStash tab.
  const jobAction = async (path: "/server-wallets/qstash/run-now" | "/server-wallets/qstash/cancel", messageId: string) => {
    setJobsBusy(true);
    try {
      const res = await fetch(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messageId }),
      });
      const data = await readJson<object>(res);
      if (!res.ok) throw new Error(data.error ?? `${path} failed (${res.status})`);
      await refreshJobs();
    } catch (e) {
      setJobsError(e instanceof Error ? e.message : String(e));
    } finally {
      setJobsBusy(false);
    }
  };

  const handleSendEth = async () => {
    setError("");
    resetMint();
    resetSendCalls();
    setBatchTxHashes([]);
    setAgentSent(null);
    setScheduled(null);

    if (!isConnected || !address) {
      setError("Please authenticate first");
      return;
    }

    if (batchRecipients.some((item) => !isAddress(item.address))) {
      setError("Enter a valid address for every recipient");
      return;
    }

    if (batchAsset === "USDC" && !usdcContractAddress) {
      setError("USDC is not available on this chain");
      return;
    }

    if (isNaN(Number(amount)) || Number(amount) <= 0 || totalSplitUnits <= BigInt(0)) {
      setError("Invalid amount");
      return;
    }

    if (totalSplitUnits > selectedBalance) {
      setError(`Batch amount exceeds your ${batchAsset} balance`);
      return;
    }

    if (totalPercent !== 100) {
      setError("Recipient percentages must add up to 100%");
      return;
    }

    // Build one call per recipient and send them as a single atomic batch via
    // EIP-5792 (wallet_sendCalls) instead of firing N separate transactions.
    const transfers = batchRecipients.flatMap((item) => {
      const value = getSplitValue(item.percent);
      return value === BigInt(0) ? [] : [{ to: item.address as Address, value }];
    });
    const calls = transfers.map(({ to, value }) =>
      batchAsset === "ETH"
        ? { to, value }
        : {
            to: usdcContractAddress as Address,
            data: encodeFunctionData({
              abi: ERC20_TRANSFER_ABI,
              functionName: "transfer",
              args: [to, value],
            }),
          },
    );

    if (calls.length === 0) {
      setError("Nothing to send");
      return;
    }

    try {
      setIsBatchSubmitting(true);
      let txHash: `0x${string}` | undefined;
      if (viaAgent) {
        txHash = await sendBatchViaAgent(transfers);
      } else {
        const { id } = await sendCallsAsync({ calls });
        // EIP-5792 is async: poll wallet_getCallsStatus until the bundle lands,
        // then surface the single on-chain transaction hash.
        const result = await waitForCallsStatus(config, { id });
        if (result.status === "failure") {
          setError("Batch transaction failed");
          await refreshBalances();
          return;
        }
        txHash = result.receipts?.[0]?.transactionHash;
      }
      if (txHash) {
        setBatchTxHashes([txHash]);
        if (!countedTxHashes.current.has(txHash)) {
          countedTxHashes.current.add(txHash);
          onGaslessTransaction?.();
        }
      }
      await refreshBalances();
      window.setTimeout(() => {
        void refreshBalances();
      }, 3000);
    } catch (err) {
      console.error("Transaction error:", err);
      // The agent path reports why (chain, permission, KMS); the wallet path
      // keeps the short message as before.
      setError(viaAgent && err instanceof Error ? err.message : "Batch transaction failed");
    } finally {
      setIsBatchSubmitting(false);
      setAgentStep(null);
    }
  };

  // Server wallet mode. The owner grants the backend's agent exactly `policy`,
  // then the agent sends `calls` from this account as one user op, now or on
  // the chosen schedule. Returns the tx hash of an instant send.
  const runViaAgent = async ({ policy, calls, summary }: { policy: Policy; calls: AgentCall[]; summary: string }) => {
    if (!connector) throw new Error("connect the embedded wallet first");
    if (!publicClient) throw new Error("no public client for the selected chain");
    if (!agentChain) throw new Error(`server wallet mode runs on testnets only; ${chain?.name ?? "this chain"} is not allowed`);

    setAgentStep("signer");
    const signer = await fetchSigner();

    setAgentStep("grant");
    // The approval covers one user op per send and expires soon after the last one.
    const approval = await grantPermission({
      connector,
      publicClient,
      signer: signer.address,
      policies: [policy],
      validUntil: Math.floor(Date.now() / 1000) + delaySeconds * effectiveRepetitions + APPROVAL_MARGIN_SECONDS,
      maxUses: effectiveRepetitions,
    });

    setAgentStep("send");
    if (delaySeconds > 0) {
      const result = await scheduleViaAgent({
        config,
        approval,
        chainId: agentChain.chain.id,
        calls,
        delaySeconds,
        repetitions: effectiveRepetitions,
        summary,
      });
      setScheduled(result);
      await refreshJobs();
      return undefined;
    }
    const sent = await sendViaAgent({ config, approval, chainId: agentChain.chain.id, calls });
    if (!sent.success) throw new Error("the agent's transaction was included but reverted");
    setAgentSent(sent);
    return sent.txHash;
  };

  // One permission per transfer. For ETH the policy caps the value per
  // recipient; for USDC it pins `transfer(to, amount)` on the token to each
  // recipient and amount.
  const sendBatchViaAgent = (transfers: { to: Address; value: bigint }[]) => {
    const policy =
      batchAsset === "ETH"
        ? toCallPolicy({
            policyVersion: CallPolicyVersion.V0_0_4,
            permissions: transfers.map(({ to, value }) => ({ target: to, valueLimit: value })),
          })
        : toCallPolicy({
            policyVersion: CallPolicyVersion.V0_0_4,
            permissions: transfers.map(({ to, value }) => ({
              target: usdcContractAddress as Address,
              abi: ERC20_TRANSFER_ABI,
              functionName: "transfer" as const,
              args: [
                { condition: ParamCondition.EQUAL, value: to },
                { condition: ParamCondition.LESS_THAN_OR_EQUAL, value },
              ] as const,
            })),
          });
    const calls = transfers.map(({ to, value }) =>
      batchAsset === "ETH"
        ? { to, valueWei: value.toString() }
        : {
            to: usdcContractAddress as Address,
            data: encodeFunctionData({ abi: ERC20_TRANSFER_ABI, functionName: "transfer", args: [to, value] }),
          },
    );
    const total = transfers.reduce((sum, { value }) => sum + value, BigInt(0));
    const totalLabel = batchAsset === "ETH" ? formatEther(total) : formatUnits(total, 6);
    return runViaAgent({
      policy,
      calls,
      summary: `${totalLabel} ${batchAsset} to ${transfers.length} recipient${transfers.length === 1 ? "" : "s"}`,
    });
  };

  // One permission: `mint(to)` on this chain's NFT contract with `to` pinned to
  // the user's own address, so the agent can only ever mint to them.
  const mintViaAgent = (to: Address, nft: Address) =>
    runViaAgent({
      policy: toCallPolicy({
        policyVersion: CallPolicyVersion.V0_0_4,
        permissions: [
          {
            target: nft,
            abi: NFT_CONTRACT_ABI,
            functionName: "mint",
            args: [{ condition: ParamCondition.EQUAL, value: to }],
          },
        ],
      }),
      calls: [{ to: nft, data: encodeFunctionData({ abi: NFT_CONTRACT_ABI, functionName: "mint", args: [to] }) }],
      summary: `Mint NFT to ${to.slice(0, 8)}…`,
    });

  const handleMintNft = async () => {
    setError("");
    resetSendCalls();
    resetMint();
    setMintedTokenId(null);
    setAgentMintTxHash(null);
    setAgentSent(null);
    setScheduled(null);

    if (!isConnected || !address) {
      setError("Please authenticate first");
      return;
    }
    if (!nftContractAddress) {
      setError("NFT minting is not available on this chain");
      return;
    }

    if (viaAgent) {
      try {
        const txHash = await mintViaAgent(address, nftContractAddress);
        if (txHash) {
          setAgentMintTxHash(txHash);
          setTimeout(() => fetchNftBalance(), 3000);
        }
      } catch (err) {
        console.error("Mint error:", err);
        setError(err instanceof Error ? err.message : "Mint failed");
      } finally {
        setAgentStep(null);
      }
      return;
    }

    try {
      // Use Wagmi's useWriteContract - provider handles gasless via EIP-7702
      await writeContract({
        address: nftContractAddress,
        abi: NFT_CONTRACT_ABI,
        functionName: "mint",
        args: [address],
      });

      // Refresh NFT balance after successful mint
      setTimeout(() => fetchNftBalance(), 3000);
    } catch (err) {
      console.error("Mint error:", err);
      setError("Mint failed");
    }
  };

  // Watch for mint success (batch sends count their gasless tx inline in
  // handleSendEth once the bundle receipt is known).
  useEffect(() => {
    if (mintResultTxHash) {
      setError("");
    }
    if (!mintResultTxHash || countedTxHashes.current.has(mintResultTxHash)) return;
    countedTxHashes.current.add(mintResultTxHash);
    onGaslessTransaction?.();
  }, [mintResultTxHash, onGaslessTransaction]);

  useEffect(() => {
    if (!mintResultTxHash || !publicClient || !address) return;

    let cancelled = false;
    const loadMintedTokenId = async () => {
      try {
        const receipt = await publicClient.waitForTransactionReceipt({
          hash: mintResultTxHash,
        });
        if (cancelled) return;

        const transferLogs = parseEventLogs({
          abi: NFT_CONTRACT_ABI,
          eventName: "Transfer",
          logs: receipt.logs,
        });
        const mintedTransfer = transferLogs.find((log) => {
          const { from, to } = log.args;
          return (
            from.toLowerCase() === zeroAddress &&
            to.toLowerCase() === address.toLowerCase()
          );
        });
        const tokenId = mintedTransfer?.args.tokenId?.toString();
        if (tokenId) setMintedTokenId(tokenId);
      } catch (err) {
        console.info("Could not resolve minted token id:", err);
      }
    };

    void loadMintedTokenId();

    return () => {
      cancelled = true;
    };
  }, [address, mintResultTxHash, publicClient]);

  const actionNoun = mode === "send-eth" ? "batch" : "mint";
  // Toggle, frequency, repetitions, and the testnet guard; the same in both modes.
  const serverWalletControls = (
    <>
      <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-gray-200 bg-white px-3 py-2.5">
        <span className="min-w-0">
          <span className="block text-sm font-medium text-gray-900">
            {mode === "send-eth" ? "Send via server wallet" : "Mint via server wallet"}
          </span>
          <span className="block text-xs text-gray-500">
            {mode === "send-eth"
              ? "Your wallet grants the backend's agent a permission for exactly these transfers; the agent sends the batch."
              : "Your wallet grants the backend's agent a permission to mint to you only; the agent sends the mint."}
          </span>
        </span>
        <input
          type="checkbox"
          checked={viaAgent}
          onChange={(e) => { setViaAgent(e.target.checked); setError(""); }}
          disabled={loading}
          className="h-4 w-4 shrink-0 accent-gray-950"
        />
      </label>

      {viaAgent && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 bg-white px-3 py-2.5">
          <span className="min-w-0">
            <span className="block text-sm font-medium text-gray-900">Frequency</span>
            <span className="block text-xs text-gray-500">
              The {actionNoun} waits on the backend this long, then the agent sends it.
            </span>
          </span>
          <select
            value={delaySeconds}
            onChange={(e) => setDelaySeconds(Number(e.target.value))}
            disabled={loading}
            className="shrink-0 rounded-md border border-gray-200 bg-white px-2 py-1.5 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          >
            {DELAY_OPTIONS.map((option) => (
              <option key={option.seconds} value={option.seconds}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      )}

      {viaAgent && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 bg-white px-3 py-2.5">
          <span className="min-w-0">
            <span className="block text-sm font-medium text-gray-900">Repetitions</span>
            <span className="block text-xs text-gray-500">
              {scheduling
                ? `The same ${actionNoun} is sent this many times, ${frequencyLabel} apart.`
                : `Pick a frequency to send the ${actionNoun} more than once.`}
            </span>
          </span>
          <select
            value={effectiveRepetitions}
            onChange={(e) => setRepetitions(Number(e.target.value))}
            disabled={loading || !scheduling}
            className="shrink-0 rounded-md border border-gray-200 bg-white px-2 py-1.5 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:bg-gray-50 disabled:text-gray-400"
          >
            {REPETITION_OPTIONS.map((count) => (
              <option key={count} value={count}>
                {count}
              </option>
            ))}
          </select>
        </div>
      )}

      {viaAgent && !agentChain && (
        <div className="flex items-start gap-2 rounded-lg border border-yellow-100 bg-yellow-50 px-4 py-3">
          <AlertCircle className="mt-0.5 h-4 w-4 text-yellow-600" />
          <p className="text-sm text-yellow-700">
            Server wallet mode runs on Sepolia or Arbitrum Sepolia only. Switch chains to send via the agent.
          </p>
        </div>
      )}
    </>
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-gray-900">
          {mode === "mint-nft" ? "Mint NFT" : "Batch Transactions"}
        </h2>
        <p className="text-sm text-gray-500 mt-1">
          {mode === "mint-nft"
            ? "The Zerodev Wallet can be configured to sponsor gas with 3 clicks on the dashboard or via our Admin API."
            : `Split ${batchAsset} across multiple recipients on ${chain?.name}`}
        </p>
      </div>

      {/* Mode Selector */}
      {!fixedMode && (
        <div className="flex gap-2 p-1 bg-gray-100 rounded-lg">
          <button
            onClick={() => { setInternalMode("mint-nft"); setError(""); resetSendCalls(); }}
            className={cn(
              "flex-1 py-2 px-4 rounded-md text-sm font-medium transition-all cursor-pointer",
              mode === "mint-nft" ? "bg-white text-gray-900 shadow-sm" : "text-gray-600 hover:text-gray-900"
            )}
          >
            Mint NFT
          </button>
          <button
            onClick={() => { setInternalMode("send-eth"); setError(""); resetMint(); }}
            className={cn(
              "flex-1 py-2 px-4 rounded-md text-sm font-medium transition-all cursor-pointer",
              mode === "send-eth" ? "bg-white text-gray-900 shadow-sm" : "text-gray-600 hover:text-gray-900"
            )}
          >
            Batch Transactions
          </button>
        </div>
      )}

      {/* No NFT contract for current chain */}
      {mode === "mint-nft" && !nftContractAddress && (
        <div className="flex items-start gap-2 px-4 py-3 bg-yellow-50 border border-yellow-100 rounded-lg">
          <AlertCircle className="h-4 w-4 text-yellow-600 mt-0.5" />
          <p className="text-sm text-yellow-700">
            NFT minting is not yet available on {chain?.name}. Switch to Sepolia to mint NFTs.
          </p>
        </div>
      )}

      {/* NFT Balance (only show in mint mode when contract exists) */}
      {mode === "mint-nft" && nftContractAddress && (
        <div className="flex items-center justify-between rounded-lg border border-gray-200 bg-gray-50 p-4">
          <div>
            <p className="mb-1 text-xs font-medium text-gray-500">Your NFT Balance</p>
            <p className="text-2xl font-bold text-gray-950">{nftBalance}</p>
          </div>
          <button
            onClick={fetchNftBalance}
            disabled={loadingBalance}
            className="p-2 text-gray-400 transition-colors hover:text-gray-700 disabled:opacity-50 cursor-pointer"
            title="Refresh balance"
          >
            <RefreshCw className={cn("h-4 w-4", loadingBalance && "animate-spin")} />
          </button>
        </div>
      )}

      {/* Form */}
      <div className="space-y-4">
        {mode === "mint-nft" && nftContractAddress && serverWalletControls}
        {mode === "send-eth" && (
          <>
            <div className="grid grid-cols-2 gap-1 rounded-lg border border-gray-200 bg-gray-100 p-1">
              {(["ETH", "USDC"] as const).map((asset) => (
                <button
                  key={asset}
                  type="button"
                  onClick={() => handleBatchAssetChange(asset)}
                  className={cn(
                    "flex h-10 items-center justify-center rounded-md border px-4 text-sm font-semibold transition-all cursor-pointer",
                    batchAsset === asset
                      ? "border-gray-200 bg-white text-gray-950 shadow-sm"
                      : "border-transparent text-gray-500 hover:bg-white hover:text-gray-800"
                  )}
                >
                  {asset}
                </button>
              ))}
            </div>

            {serverWalletControls}

            {showFundingHint && (
              <div className="flex flex-col gap-3 rounded-lg border border-blue-100 bg-blue-50 px-3 py-3 text-sm text-blue-900 sm:flex-row sm:items-center sm:justify-between">
                <span>
                  {showFaucetCopiedHint
                    ? "Opening the Circle faucet — pick Arbitrum Sepolia and paste your address."
                    : batchAsset === "USDC"
                      ? "Need testnet USDC for this split?"
                      : "No ETH detected. Transfer ETH on Arbitrum Sepolia, or try USDC for a faucet."}
                </span>
                {batchAsset === "USDC" && (
                  <div className="relative shrink-0 self-start sm:self-auto">
                    {showFaucetCopiedHint && (
                      <div className="absolute bottom-full left-1/2 z-10 mb-2 -translate-x-1/2 whitespace-nowrap rounded-md bg-[var(--ink)] px-2.5 py-1.5 text-xs font-semibold text-white shadow-lg">
                        <span className="inline-flex items-center gap-1">
                          <Check className="h-3.5 w-3.5 text-green-400" />
                          Address copied!
                        </span>
                        <span className="absolute left-1/2 top-full h-0 w-0 -translate-x-1/2 border-x-4 border-t-4 border-x-transparent border-t-[var(--ink)]" />
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={handleOpenFaucet}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 cursor-pointer"
                    >
                      {showFaucetCopiedHint ? "Opening faucet…" : "Get testnet USDC"}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            )}

            <div>
              <div className="mb-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <label className="block text-sm font-medium text-gray-700">
                  Total {batchAsset} to split
                </label>
                <span className="inline-flex w-fit items-center rounded-full border border-gray-200 bg-gray-50 px-2.5 py-1 text-xs font-semibold text-gray-800">
                  Available: {selectedBalanceLabel} {batchAsset}
                </span>
              </div>
              <input
                type="text"
                value={amount}
                onChange={(e) => handleAmountChange(e.target.value)}
                disabled={!hasSelectedBalance}
                placeholder={batchAsset === "ETH" ? "0.001" : "20"}
                className={cn(
                  "w-full px-4 py-2.5 rounded-lg border border-gray-200 text-sm",
                  "focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent",
                  "text-gray-900 placeholder:text-gray-400 disabled:bg-gray-50 disabled:text-gray-400"
                )}
              />
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <label className="text-sm font-medium text-gray-700">
                  Recipients
                </label>
                <button
                  type="button"
                  onClick={addBatchRecipient}
                  disabled={!hasSelectedBalance || batchRecipients.length >= 4}
                  className="inline-flex items-center gap-1.5 rounded-md border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add recipient
                </button>
              </div>

              <div className="space-y-3">
                {batchRecipients.map((item, index) => (
                  <div key={item.id} className="rounded-lg border border-gray-200 bg-white p-3">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-xs font-semibold text-gray-500">
                        Recipient {index + 1}
                      </p>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-gray-900">
                          {item.percent}%
                        </span>
                        <span className="inline-flex w-fit items-center rounded-full border border-gray-200 bg-gray-50 px-2.5 py-1 text-xs font-semibold text-gray-800">
                          {formatSplitValue(item.percent) || "0"} {batchAsset}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeBatchRecipient(item.id)}
                          disabled={!hasSelectedBalance || batchRecipients.length <= 1}
                          className="text-gray-400 transition-colors hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:text-gray-400 cursor-pointer"
                          title={batchRecipients.length <= 1 ? "At least one recipient is required" : "Remove recipient"}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={item.address}
                      onChange={(e) => updateBatchAddress(item.id, e.target.value)}
                      disabled={!hasSelectedBalance}
                      placeholder="0x..."
                      className={cn(
                        "mt-2 w-full rounded-md border border-gray-200 px-3 py-2 font-mono text-xs",
                        "focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent",
                        "text-gray-900 placeholder:text-gray-400 disabled:bg-gray-50 disabled:text-gray-400"
                      )}
                    />
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={item.percent}
                      onChange={(e) => updateBatchPercent(item.id, Number(e.target.value))}
                      disabled={!hasSelectedBalance}
                      className="mt-3 w-full accent-gray-950 disabled:opacity-40"
                    />
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs">
                <span className="font-medium text-gray-600">Allocation</span>
                <span className={cn(
                  "font-mono font-semibold",
                  totalPercent === 100 ? "text-gray-900" : "text-red-600"
                )}>
                  {totalPercent}%
                </span>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Action Button */}
      <button
        onClick={() => mode === "send-eth" ? handleSendEth() : handleMintNft()}
        disabled={loading || (viaAgent && !agentChain) || (mode === "send-eth" && (!hasSelectedBalance || batchRecipients.some((item) => !item.address))) || (mode === "mint-nft" && !nftContractAddress)}
        className={cn(
          "w-full py-3 px-4 rounded-lg font-semibold text-sm transition-all duration-200 cursor-pointer",
          "disabled:opacity-50 disabled:cursor-not-allowed",
          "flex items-center justify-center gap-2",
          "border border-gray-950 bg-gray-950 text-white hover:bg-black hover:shadow-sm"
        )}
      >
        {loading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            {agentStep ? agentStepLabel[agentStep] : mode === "send-eth" ? "Sending batch..." : "Minting..."}
          </>
        ) : (
          <>
            {mode === "send-eth" ? (
              <>
                <Send className="h-4 w-4" />
                {scheduling
                  ? effectiveRepetitions > 1
                    ? `Schedule Batch ×${effectiveRepetitions}, every ${frequencyLabel}, via server wallet`
                    : `Schedule Batch in ${frequencyLabel} via server wallet`
                  : viaAgent
                    ? "Send Batch via server wallet"
                    : "Send Batch"}
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                {scheduling
                  ? effectiveRepetitions > 1
                    ? `Schedule Mint ×${effectiveRepetitions}, every ${frequencyLabel}, via server wallet`
                    : `Schedule Mint in ${frequencyLabel} via server wallet`
                  : viaAgent
                    ? "Mint via server wallet"
                    : "Mint"}
              </>
            )}
          </>
        )}
      </button>

      {/* Error */}
      {transactionError && (
        <div className="flex items-start gap-2 px-4 py-3 bg-red-50 border border-red-100 rounded-lg overflow-hidden">
          <AlertCircle className="h-4 w-4 text-red-600 mt-0.5 shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-medium text-red-900">Transaction Failed</p>
            <p className="text-sm text-red-700 mt-0.5 break-words line-clamp-3">{transactionError}</p>
          </div>
        </div>
      )}

      {!transactionError && successTxHash && explorerUrl && (
        <div className="flex flex-col gap-3 rounded-lg border border-gray-200 bg-white px-4 py-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-700">
              <Check className="h-4 w-4" />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-baseline sm:gap-2">
              <p className="shrink-0 text-sm font-semibold text-gray-950">
                {mode === "mint-nft"
                  ? `${agentSent ? "NFT minted by the server wallet" : "NFT minted"}${mintedTokenId ? `: Token #${mintedTokenId}` : agentSent ? "" : " successfully"}`
                  : agentSent
                    ? "Batch sent by the server wallet"
                    : "Batch sent successfully"}
              </p>
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                {agentSent && (
                  <span className="text-xs font-semibold text-emerald-700" title={agentSent.signer}>
                    Signed by {agentSent.signer.slice(0, 8)}…{agentSent.signer.slice(-4)}
                  </span>
                )}
                {mode === "mint-nft" && (
                  <span className="text-xs font-semibold text-emerald-700">
                    Gas sponsored
                  </span>
                )}
                {mode === "send-eth" && explorerBaseUrl && batchRecipients.map((item, index) => (
                  <a
                    key={item.id}
                    href={`${explorerBaseUrl}/address/${item.address}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-semibold text-gray-700 underline-offset-2 hover:text-gray-950 hover:underline"
                  >
                    Recipient {index + 1}
                  </a>
                ))}
                <span className="font-mono text-xs text-gray-500">
                  {shortTxHash}
                </span>
              </div>
            </div>
          </div>
          <a
            href={explorerUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-semibold text-gray-800 transition-colors hover:bg-gray-100"
          >
            {mode === "send-eth" ? "View transaction" : "View on Explorer"}
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      )}

      {!transactionError && scheduled && (
        <div className="flex items-center gap-2.5 rounded-lg border border-gray-200 bg-white px-4 py-3 shadow-sm">
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-amber-50 text-amber-700">
            <Check className="h-4 w-4" />
          </span>
          <div className="min-w-0 text-sm">
            <p className="font-semibold text-gray-950">Scheduled</p>
            <p className="text-gray-600">
              The agent sends at {scheduled.scheduled.map((run) => formatTime(run.scheduledFor)).join(", ")}; the rows below track it.
            </p>
          </div>
        </div>
      )}

      {viaAgent && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-gray-900">Scheduled via server wallet</h3>
            <button
              type="button"
              onClick={() => void refreshJobs()}
              disabled={jobsBusy}
              className="p-1 text-gray-400 transition-colors hover:text-gray-700 disabled:opacity-50 cursor-pointer"
              title="Refresh"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>
          {jobsError && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{jobsError}</p>}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-gray-500">
                <tr>
                  <th className="py-1">What</th>
                  <th>Scheduled for</th>
                  <th>State</th>
                  <th>Result</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {jobs.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-4 text-gray-500">
                      Nothing scheduled yet.
                    </td>
                  </tr>
                )}
                {jobs.map((job) => {
                  const pending = job.state === "CREATED" || job.state === "RETRY";
                  const wait = job.scheduledFor ? Math.max(0, Math.round((job.scheduledFor - jobsNow) / 1000)) : 0;
                  const jobExplorer = demoChain(job.chainId)?.chain.blockExplorers?.default.url;
                  return (
                    <tr key={job.messageId} className="border-t align-top">
                      <td className="py-1.5 pr-2">{job.summary || job.messageId.slice(0, 8)}</td>
                      <td className="pr-2 whitespace-nowrap">
                        {formatTime(job.scheduledFor)}{" "}
                        {pending && <span className="text-gray-500">{wait > 0 ? `in ${wait}s` : "due"}</span>}
                      </td>
                      <td className="pr-2">
                        <span className={job.state === "DELIVERED" ? "text-green-700" : pending ? "text-amber-700" : "text-gray-700"}>
                          {job.state}
                        </span>
                      </td>
                      <td className="pr-2">
                        {job.sent ? (
                          <a
                            href={`${jobExplorer}/tx/${job.sent.txHash}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={cn("inline-flex items-center gap-1 underline-offset-2 hover:underline", job.sent.success ? "text-gray-800" : "text-red-700")}
                          >
                            {job.sent.success ? "sent" : "reverted"} {job.sent.txHash.slice(0, 10)}…
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : job.error ? (
                          <span className="text-red-700 break-words">{job.error}</span>
                        ) : job.state === "DELIVERED" ? (
                          <span className="text-gray-500" title="The backend has restarted since; the dev terminal has the hash">delivered, hash not kept</span>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap text-right">
                        {pending && (
                          <>
                            <button
                              type="button"
                              title="Run now"
                              disabled={jobsBusy}
                              onClick={() => void jobAction("/server-wallets/qstash/run-now", job.messageId)}
                              className="mr-2 text-gray-600 hover:text-black disabled:opacity-50 cursor-pointer"
                            >
                              <Play className="inline h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              title="Cancel"
                              disabled={jobsBusy}
                              onClick={() => void jobAction("/server-wallets/qstash/cancel", job.messageId)}
                              className="text-gray-600 hover:text-red-700 disabled:opacity-50 cursor-pointer"
                            >
                              <X className="inline h-4 w-4" />
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
