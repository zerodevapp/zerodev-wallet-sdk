import "server-only";

import { deserializePermissionAccount } from "@zerodev/permissions";
import { toECDSASigner } from "@zerodev/permissions/signers";
import { createKernelAccountClient, createZeroDevPaymasterClient } from "@zerodev/sdk";
import { isAddress, isHex } from "viem";
import type { AgentCall, Sent } from "../agent";
import { demoChainOrThrow } from "../demoChains";
import { aaTransport, entryPoint, kernelVersion, publicClient } from "./kernel";
import { serverWallet, signerAddress } from "./serverWallet";

/** What the agent needs to act: the owner's approval, the chain it was signed for, the calls. */
export type ExecuteRequest = { approval: string; chainId: number; calls: AgentCall[] };

/** Checks a request body. Bad input throws with status 400. */
export function parseExecuteRequest(body: unknown): ExecuteRequest {
  const { approval, chainId, calls } = (body ?? {}) as { approval?: unknown; chainId?: unknown; calls?: unknown };
  if (typeof approval !== "string" || !approval) throw badRequest("approval required");
  // Testnets only, whatever the client asked for.
  const { chain } = demoChainOrThrow(typeof chainId === "number" ? chainId : undefined);
  if (!Array.isArray(calls) || calls.length === 0) throw badRequest("calls required");
  const parsed = calls.map((call: { to?: unknown; valueWei?: unknown; data?: unknown }): AgentCall => {
    if (typeof call?.to !== "string" || !isAddress(call.to)) throw badRequest("every call needs `to` as an address");
    if (call.valueWei !== undefined && (typeof call.valueWei !== "string" || !/^\d+$/.test(call.valueWei))) {
      throw badRequest("valueWei must be a decimal wei string");
    }
    if (call.data !== undefined && (typeof call.data !== "string" || !isHex(call.data))) throw badRequest("data must be hex");
    return {
      to: call.to,
      ...(call.valueWei !== undefined && { valueWei: call.valueWei }),
      ...(call.data !== undefined && { data: call.data }),
    };
  });
  return { approval, chainId: chain.id, calls: parsed };
}

function badRequest(message: string) {
  return Object.assign(new Error(message), { status: 400 });
}

/**
 * The agent acting under a user's permission: rebuilds the user's Kernel
 * account from the approval with the server wallet as the signer, then sends
 * the calls as one user op. The on-chain policy, not this code, decides what
 * is allowed.
 */
export function executeCalls(request: ExecuteRequest): Promise<Sent> {
  return inTurn(() => send(request));
}

/**
 * Sends run one at a time. Two user ops built before the first is mined would
 * carry the same nonce, and repetitions can land that close together. On
 * globalThis because next dev may load this module once per route.
 */
const queue = ((globalThis as { __serverWalletQueue?: { tail: Promise<unknown>; inFlight: number } }).__serverWalletQueue ??= {
  tail: Promise.resolve(),
  inFlight: 0,
});

async function inTurn<T>(fn: () => Promise<T>): Promise<T> {
  if (queue.inFlight > 0) console.log("[server-wallet] waiting for the previous send to finish", { ahead: queue.inFlight });
  queue.inFlight += 1;
  const run = queue.tail.then(fn, fn);
  queue.tail = run.then(
    () => {},
    () => {},
  );
  try {
    return await run;
  } finally {
    queue.inFlight -= 1;
  }
}

async function send({ approval, chainId, calls }: ExecuteRequest): Promise<Sent> {
  const { chain } = demoChainOrThrow(chainId);

  // The server wallet as a viem account, signing through the KMS with the agent key.
  const { address: signer } = await signerAddress();
  const wallet = serverWallet();
  const sessionKeySigner = await toECDSASigner({ signer: await wallet.toAccount({ address: signer }) });

  const client = publicClient(chain.id);
  const account = await deserializePermissionAccount(client, entryPoint, kernelVersion, approval, sessionKeySigner);
  const kernelClient = createKernelAccountClient({
    account,
    chain,
    client,
    bundlerTransport: aaTransport(chain.id),
    paymaster: createZeroDevPaymasterClient({ chain, transport: aaTransport(chain.id) }),
  });

  const executions = calls.map(({ to, valueWei, data }) => ({ to, value: BigInt(valueWei ?? "0"), data: data ?? "0x" }) as const);
  console.log("[server-wallet] agent sending", {
    from: account.address,
    signer,
    chainId: chain.id,
    calls: executions.map(({ to, value, data }) => ({
      to,
      valueWei: value.toString(),
      data: data === "0x" ? "0x" : `${data.slice(0, 10)}… (${(data.length - 2) / 2} bytes)`,
    })),
  });
  const userOpHash = await kernelClient.sendUserOperation({ calls: executions });
  console.log("[server-wallet] user op submitted", { userOpHash });
  const receipt = await kernelClient.waitForUserOperationReceipt({ hash: userOpHash, timeout: 55_000 });
  // The bundler's node reports the op mined before our RPC has the block. The next
  // send reads its nonce from our RPC, so hold the queue until the block is there,
  // or that send reuses this op's nonce and fails with AA25.
  await client.waitForTransactionReceipt({ hash: receipt.receipt.transactionHash });
  console.log("[server-wallet] user op mined", {
    txHash: receipt.receipt.transactionHash,
    success: receipt.success,
    block: receipt.receipt.blockNumber.toString(),
  });

  return {
    chainId: chain.id,
    from: account.address,
    signer,
    userOpHash,
    txHash: receipt.receipt.transactionHash,
    success: receipt.success,
  };
}
