import "server-only";

import { getEntryPoint, KERNEL_V3_3 } from "@zerodev/sdk/constants";
import { createPublicClient, http } from "viem";
import { requiredEnv } from "./api";
import { demoChainOrThrow } from "../demoChains";

export const entryPoint = getEntryPoint("0.7");
export const kernelVersion = KERNEL_V3_3;

export function publicClient(chainId: number) {
  const { chain, rpcUrl } = demoChainOrThrow(chainId);
  return createPublicClient({ chain, transport: http(rpcUrl || undefined) });
}

/**
 * ZeroDev bundler and paymaster for the project on the given chain; same shape
 * wallet-react uses. The project is the embedded wallet's, so its gas
 * sponsorship covers the account whether the browser or this backend sends.
 * SERVER_WALLET_PROJECT_ID picks the KMS project only. The host must match the
 * environment the project lives in: a staging-dashboard project is unknown to
 * the production host.
 */
export function aaUrl(chainId: number) {
  const projectId = requiredEnv("NEXT_PUBLIC_ZERODEV_PROJECT_ID");
  const host = (process.env.SERVER_WALLET_AA_HOST || process.env.NEXT_PUBLIC_ZERODEV_AA_HOST || "https://rpc.zerodev.app").replace(/\/+$/, "");
  return `${host}/api/v3/${projectId}/chain/${chainId}?provider=ULTRA_RELAY`;
}

/**
 * Transport for the bundler and paymaster. A server sends no Origin, and the
 * project's access allowlist checks one, so send the same origin the KMS calls
 * use; it must be on the project's allowlist.
 */
export function aaTransport(chainId: number) {
  const origin = process.env.SERVER_WALLET_ORIGIN || process.env.NEXT_PUBLIC_APP_URL;
  return http(aaUrl(chainId), origin ? { fetchOptions: { headers: { Origin: origin } } } : undefined);
}
