import "server-only";

import { getAddress, isHex } from "viem";
import { requestMessage } from "../signedRequest";
import type { ExecuteRequest } from "./agentExecute";
import { publicClient } from "./kernel";

/**
 * Rejects a request that the account in the approval did not sign. `body` is
 * the parsed request body. The account signed everything in it except `expires`
 * and `signature`. The chain decides whether the signature counts, so the check
 * holds for a plain EOA, a deployed Kernel account and one not deployed yet.
 */
export async function requireAccountSignature(body: Record<string, unknown>, { approval, chainId }: ExecuteRequest) {
  const { expires, signature, ...payload } = body;
  if (typeof expires !== "number" || typeof signature !== "string" || !isHex(signature)) {
    throw unauthorized("request is not signed");
  }
  if (expires < Date.now()) throw unauthorized("the request's signature has expired");
  const valid = await publicClient(chainId).verifyMessage({
    address: approvalAccount(approval),
    message: requestMessage(payload, expires),
    signature,
  });
  if (!valid) throw unauthorized("request is not signed by the account in the approval");
}

/** The account an approval is for. The agent's user op is sent from this address. */
function approvalAccount(approval: string) {
  try {
    return getAddress(JSON.parse(Buffer.from(approval, "base64").toString()).accountParams.accountAddress);
  } catch {
    throw unauthorized("approval names no account");
  }
}

function unauthorized(message: string) {
  return Object.assign(new Error(message), { status: 401 });
}
