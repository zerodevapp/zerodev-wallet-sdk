import type { Chain } from "viem";
import { arbitrumSepolia, sepolia } from "viem/chains";

/**
 * Chains the server-wallet demo may act on. Testnets only: the permission lets
 * the backend move funds from the user's account, so mainnets are refused on
 * both sides regardless of what the dashboard has selected.
 */
const DEMO_CHAINS: Record<number, { chain: Chain; rpcUrl: string | undefined }> = {
  [arbitrumSepolia.id]: { chain: arbitrumSepolia, rpcUrl: process.env.NEXT_PUBLIC_ARB_SEPOLIA_RPC_URL },
  [sepolia.id]: { chain: sepolia, rpcUrl: process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL },
};

export function demoChain(chainId: number | undefined) {
  return chainId === undefined ? undefined : DEMO_CHAINS[chainId];
}

export function demoChainOrThrow(chainId: number | undefined) {
  const entry = demoChain(chainId);
  if (!entry) {
    throw new Error(
      `chain ${chainId ?? "(none)"} is not allowed for the server-wallet demo; switch to ${Object.values(DEMO_CHAINS)
        .map((c) => c.chain.name)
        .join(" or ")}`,
    );
  }
  return entry;
}
