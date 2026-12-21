import { NextResponse } from "next/server";
import { withJsonErrors } from "../api";
import { signerAddress } from "../serverWallet";

export const dynamic = "force-dynamic";

/**
 * The server wallet address a user grants a permission to. Public data, so the
 * frontend may read it; the agent key behind the lookup stays here.
 */
export const GET = withJsonErrors(async () => NextResponse.json(await signerAddress()));
