import { NextResponse } from "next/server";
import { executeCalls, parseExecuteRequest } from "../agentExecute";
import { withJsonErrors } from "../api";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Sends the calls now. The delayed path lives in `../../qstash`. */
export const POST = withJsonErrors(async (request: Request) =>
  NextResponse.json(await executeCalls(parseExecuteRequest(await request.json()))),
);
