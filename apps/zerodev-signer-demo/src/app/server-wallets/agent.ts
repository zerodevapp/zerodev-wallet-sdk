import { signerToEcdsaValidator } from "@zerodev/ecdsa-validator";
import { type Policy, serializePermissionAccount, toPermissionValidator } from "@zerodev/permissions";
import { toRateLimitPolicy, toTimestampPolicy } from "@zerodev/permissions/policies";
import { toECDSASigner } from "@zerodev/permissions/signers";
import { addressToEmptyAccount, createKernelAccount } from "@zerodev/sdk";
import { getEntryPoint, KERNEL_V3_3 } from "@zerodev/sdk/constants";
import type { createZeroDevWalletStore } from "@zerodev/wallet-react";
import type { Hex, PublicClient } from "viem";
import type { Config, Connector } from "wagmi";
import { signMessage } from "wagmi/actions";
import { readJson } from "./readJson";
import { requestMessage } from "./signedRequest";

/**
 * Browser side of the server-wallet flow, used by the mint and batch forms.
 * Three steps: learn the agent's address, grant it a
 * permission with the embedded wallet, hand the approval to the backend.
 * The agent key never appears here; only addresses cross from the backend.
 */

export type Signer = { address: Hex; pinned: boolean };
export type AgentCall = { to: Hex; valueWei?: string; data?: Hex };
export type Sent = { chainId: number; from: Hex; signer: Hex; userOpHash: Hex; txHash: Hex; success: boolean };

type ConnectorWithStore = { getStore(): Promise<ReturnType<typeof createZeroDevWalletStore>> };

const entryPoint = getEntryPoint("0.7");
const kernelVersion = KERNEL_V3_3;

/** How long the backend accepts a signed request. Covers clock drift between browser and server. */
const REQUEST_TTL_MS = 5 * 60_000;

/** 1. The server wallet address a permission should name as its signer. */
export async function fetchSigner(): Promise<Signer> {
  const res = await fetch("/server-wallets/backend/signer", { cache: "no-store" });
  const data = await readJson<Signer>(res);
  if (!res.ok || !data.address) throw new Error(data.error ?? `signer request failed (${res.status})`);
  return { address: data.address, pinned: data.pinned };
}

/**
 * 2. The embedded wallet, as owner, approves `signer` acting on its account
 *    under `policies`, until `validUntil` and for at most `maxUses` user ops.
 *    Returns the serialized approval the backend needs; the enable signature
 *    inside it is the owner's.
 */
export async function grantPermission({
  connector,
  publicClient,
  signer,
  policies,
  validUntil,
  maxUses,
}: {
  connector: Connector;
  publicClient: PublicClient;
  signer: Hex;
  policies: Policy[];
  /** Unix seconds. The chain rejects the agent's user ops after this. */
  validUntil: number;
  /** How many user ops the agent may send under this approval, in total. */
  maxUses: number;
}): Promise<string> {
  const store = await (connector as unknown as ConnectorWithStore).getStore();
  const eoaAccount = store.getState().eoaAccount;
  if (!eoaAccount) throw new Error("no embedded wallet account in the connector");

  const permissionPlugin = await toPermissionValidator(publicClient, {
    entryPoint,
    kernelVersion,
    signer: await toECDSASigner({ signer: addressToEmptyAccount(signer) }),
    // The chain enforces both limits, so a copied approval stops working once
    // the sends it was made for have run, or at `validUntil` if they never do.
    policies: [...policies, toTimestampPolicy({ validUntil }), toRateLimitPolicy({ count: maxUses })],
  });

  // Same account the user already has: same owner, same validator, same address.
  const mode = process.env.NEXT_PUBLIC_WALLET_MODE ?? "7702";
  const account =
    mode === "7702"
      ? await createKernelAccount(publicClient, {
          entryPoint,
          kernelVersion,
          eip7702Account: eoaAccount,
          plugins: { regular: permissionPlugin },
        })
      : await createKernelAccount(publicClient, {
          entryPoint,
          kernelVersion,
          plugins: {
            sudo: await signerToEcdsaValidator(publicClient, { signer: eoaAccount, entryPoint, kernelVersion }),
            regular: permissionPlugin,
          },
        });
  return serializePermissionAccount(account);
}

/**
 * Adds the account's signature over `payload` and a deadline. The backend acts
 * only on a request the approval's account signed, so a copied approval alone
 * cannot call it.
 */
export async function signRequest<T extends object>(config: Config, payload: T) {
  const expires = Date.now() + REQUEST_TTL_MS;
  const signature = await signMessage(config, { message: requestMessage(payload, expires) });
  return { ...payload, expires, signature };
}

/** 3. The backend sends `calls` from the user's account in one user op, signed by the server wallet. */
export async function sendViaAgent({
  config,
  approval,
  chainId,
  calls,
}: {
  config: Config;
  approval: string;
  chainId: number;
  calls: AgentCall[];
}): Promise<Sent> {
  const res = await fetch("/server-wallets/backend/execute", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(await signRequest(config, { approval, chainId, calls })),
  });
  const data = await readJson<Sent>(res);
  if (!res.ok || !data.txHash) throw new Error(data.error ?? `execute failed (${res.status})`);
  return data;
}
