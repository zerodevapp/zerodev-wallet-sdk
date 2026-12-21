import { NextResponse } from "next/server";
import { requireAccountSignature } from "../accountSignature";
import { executeCalls, parseExecuteRequest } from "../agentExecute";
import { withJsonErrors } from "../api";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Sends the calls now. The delayed path lives in `../../qstash`. */
export const POST = withJsonErrors(async (request: Request) => {
  const body = await request.json();
  const execute = parseExecuteRequest(body);
  await requireAccountSignature(body, execute);
  return NextResponse.json(await executeCalls(execute));
});
