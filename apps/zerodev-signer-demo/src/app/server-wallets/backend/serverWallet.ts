import "server-only";

import { createZeroDevServerWallet } from "@zerodev/wallet-core/server";
import { type Hex, isAddress } from "viem";
import { requiredEnv } from "./api";

/**
 * The demo's server wallet, built from env. The agent key never leaves this
 * process; the frontend only ever receives addresses from the routes that use it.
 *
 * AGENT_PRIVATE_KEY             agent key on the wallet set; `read` for the
 *                               signer lookup, `sign` for acting under a permission
 * SERVER_WALLET_ORG_ID          the wallet set's sub-organization ID
 * SERVER_WALLET_ADDRESS         optional, pins which wallet address is the signer
 * SERVER_WALLET_PROJECT_ID      optional, defaults to NEXT_PUBLIC_ZERODEV_PROJECT_ID
 * SERVER_WALLET_PROXY_BASE_URL  optional, defaults to NEXT_PUBLIC_KMS_PROXY_BASE_URL, then production
 * SERVER_WALLET_ORIGIN          optional, defaults to NEXT_PUBLIC_APP_URL; must be on the project's ACL
 */
export function serverWallet() {
  const projectId = process.env.SERVER_WALLET_PROJECT_ID || requiredEnv("NEXT_PUBLIC_ZERODEV_PROJECT_ID");
  const proxyBaseUrl = process.env.SERVER_WALLET_PROXY_BASE_URL || process.env.NEXT_PUBLIC_KMS_PROXY_BASE_URL;
  const origin = process.env.SERVER_WALLET_ORIGIN || process.env.NEXT_PUBLIC_APP_URL;
  return createZeroDevServerWallet({
    projectId,
    organizationId: requiredEnv("SERVER_WALLET_ORG_ID"),
    privateKey: requiredEnv("AGENT_PRIVATE_KEY"),
    ...(proxyBaseUrl && { proxyBaseUrl }),
    ...(origin && { fetchOptions: { headers: { Origin: origin } } }),
  });
}

/** The address a permission should name as its signer: pinned by env, else the set's first address. */
export async function signerAddress(): Promise<{ address: Hex; pinned: boolean }> {
  const pinned = process.env.SERVER_WALLET_ADDRESS;
  if (pinned) {
    if (!isAddress(pinned, { strict: false })) {
      throw new Error(
        `SERVER_WALLET_ADDRESS must be a 0x-prefixed 20-byte address, got ${pinned}; a wallet id is not an address`,
      );
    }
    return { address: pinned, pinned: true };
  }
  const { walletAddresses } = await serverWallet().getWallets();
  const address = walletAddresses[0];
  if (!address) throw new Error("The wallet set has no addresses yet; create a wallet or set SERVER_WALLET_ADDRESS");
  return { address, pinned: false };
}
