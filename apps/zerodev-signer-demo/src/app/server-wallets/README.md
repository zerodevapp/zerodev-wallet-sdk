# Server wallets in the signer demo

A server wallet is a wallet your backend holds. In this demo it sends transactions from a user's
smart account, under a permission the user grants in the browser. The user signs once, and the
backend can then act within that permission without the user being online.

The UI is one checkbox, "Send via server wallet" in the Batch tab and "Mint via server wallet" in
the Mint tab. Both live in `../components/SendTransactionTest.tsx`. Everything else the feature
added is in this folder.

## What is where

| Path | Runs in | Job |
|---|---|---|
| `agent.ts` | browser | Reads the server wallet's address, grants the permission, signs and sends requests to the backend |
| `demoChains.ts` | both | The chains the demo may act on. Testnets only |
| `signedRequest.ts` | both | The message the account signs to authorize one request |
| `readJson.ts` | browser | Reads a fetch response that may not be JSON |
| `backend/` | server | Executes the calls the client sends. This is the part to copy |
| `qstash/` | server, one browser file | Optional. Delays and repeats a send with QStash |

A `route.ts` file is served at its folder path. `backend/execute/route.ts` answers
`POST /server-wallets/backend/execute`.

## How one send works

1. The browser calls `fetchSigner()`. `GET /server-wallets/backend/signer` returns the server
   wallet's address.
2. The browser calls `grantPermission()`. The user's wallet signs a permission that names that
   address as its signer and lists the policies it must obey. The result is one string, the
   `approval`.
3. The browser calls `sendViaAgent()`. The user's wallet signs the request, and the browser posts
   `{ approval, chainId, calls, expires, signature }` to `/server-wallets/backend/execute`.
4. The server checks that the account in the approval signed the request.
5. The server rebuilds the user's Kernel account from the approval, with the server wallet as the
   signer, and sends the calls as one sponsored user op.

The policies inside the approval are enforced on chain. `grantPermission()` always adds two limits
to the ones the form passes:

- **Call policy, from the form.** Exactly the transfers or the mint in the form, so the backend
  cannot send anything else from the account.
- **Timestamp policy.** The approval expires at `validUntil`. The form sets it to 10 minutes after
  the last scheduled send.
- **Rate limit policy.** The approval covers `maxUses` user ops in total. The form sets it to the
  number of sends, so 1 for an instant send and up to 3 for a schedule.

An approval that leaks is therefore worth little. It can only run a send the user already asked
for, and it stops working once those sends have run or the expiry passes.

## Who may call the backend

`execute` and `schedule` act only on a request that the account in the approval signed. A copied
approval is not enough to call them.

- **Browser.** `signRequest()` in `agent.ts` has the connected wallet sign
  `requestMessage(body, expires)` from `signedRequest.ts`. The message holds a keccak256 digest of
  the JSON body and a deadline 5 minutes ahead.
- **Server.** `requireAccountSignature()` in `backend/accountSignature.ts` rebuilds the message from
  the body it received and passes it to viem's `verifyMessage` with the approval's account address.
  A missing signature, a changed body, another signer or a passed deadline gets a 401.
- **All three wallet modes.** `verifyMessage` asks the chain whether the account accepts the
  signature, so the check holds for a plain EOA, a deployed Kernel account and one not deployed yet.

A signed request is not single-use. Someone who captures one can send it again until the deadline,
and the rate limit policy still caps the user ops. The message QStash holds carries no request
signature. `receive` trusts the QStash signature instead.

## backend/

| File | Job |
|---|---|
| `serverWallet.ts` | Builds `createZeroDevServerWallet` from env. `signerAddress()` picks the address |
| `kernel.ts` | Kernel v3.3 and EntryPoint 0.7 constants, the public client, the bundler and paymaster URL |
| `agentExecute.ts` | `parseExecuteRequest` checks the body. `executeCalls` queues the send. `send` does it |
| `accountSignature.ts` | `requireAccountSignature` rejects a request the approval's account did not sign |
| `api.ts` | `withJsonErrors` turns a throw into a JSON error. `requiredEnv` names the missing variable |
| `signer/route.ts` | `GET /server-wallets/backend/signer` |
| `execute/route.ts` | `POST /server-wallets/backend/execute` |

The core of `send`, without logging:

```ts
// The server wallet as a viem account. It signs through the KMS with the agent key.
const wallet = createZeroDevServerWallet({ projectId, organizationId, privateKey });
const signer = await toECDSASigner({ signer: await wallet.toAccount({ address }) });

// The user's account, rebuilt from the approval the browser sent.
const account = await deserializePermissionAccount(publicClient, entryPoint, kernelVersion, approval, signer);

const kernelClient = createKernelAccountClient({
  account,
  chain,
  client: publicClient,
  bundlerTransport,
  paymaster: createZeroDevPaymasterClient({ chain, transport: bundlerTransport }),
});
const userOpHash = await kernelClient.sendUserOperation({ calls });
```

Two details in `agentExecute.ts` matter once sends overlap:

- Sends run one at a time. Two user ops built before the first is mined carry the same nonce.
- After the bundler reports a user op mined, `send` waits until the app's own RPC has the
  transaction too. The next send reads its nonce from that RPC. Without the wait it reuses the
  nonce and fails with `AA25 invalid account nonce`.

## qstash/

QStash is a hosted queue. The demo uses it to hold a send for a delay and to repeat it.

| File | Job |
|---|---|
| `qstash.ts` | QStash client, signature receiver, `receiveUrl`, `listJobs`, the `ScheduledBatch` message, and the outcome of each delivery |
| `scheduleViaAgent.ts` | Browser call that signs and schedules a send |
| `schedule/route.ts` | Checks the account's signature, then publishes one message per repetition, each with a longer delay |
| `receive/route.ts` | QStash posts here when a delay ends. Verifies the `upstash-signature` header, then calls the same `executeCalls` as the instant path |
| `jobs/route.ts` | The jobs list: QStash's delivery state plus the transaction hash |
| `ScheduledJobs.tsx` | Draws that list in the form, one card per job, with its state, time, chain and transaction link |
| `cancel/route.ts`, `run-now/route.ts` | The two buttons on a waiting job |

Nothing in `backend/` or `agent.ts` imports from `qstash/`. To drop scheduling, delete this folder
and the Frequency, Repetitions and `ScheduledJobs` parts of `SendTransactionTest.tsx`.

## Environment

Set these in `apps/zerodev-signer-demo/.env.local`. None of them reaches the browser.

| Variable | Needed | Meaning |
|---|---|---|
| `AGENT_PRIVATE_KEY` | yes | Agent key on the wallet set. Needs the `read` role for the address lookup and `sign` to send |
| `SERVER_WALLET_ORG_ID` | yes | The wallet set's sub-organization id |
| `SERVER_WALLET_ADDRESS` | no | Pins the signer address. Default is the set's first address |
| `SERVER_WALLET_PROJECT_ID` | no | Project for the KMS calls. Default is `NEXT_PUBLIC_ZERODEV_PROJECT_ID`. The bundler and paymaster calls always use `NEXT_PUBLIC_ZERODEV_PROJECT_ID` |
| `SERVER_WALLET_PROXY_BASE_URL` | no | KMS URL. Default is `NEXT_PUBLIC_KMS_PROXY_BASE_URL`, then production |
| `SERVER_WALLET_AA_HOST` | no | Bundler and paymaster host. Default is `NEXT_PUBLIC_ZERODEV_AA_HOST`, then `https://rpc.zerodev.app` |
| `SERVER_WALLET_ORIGIN` | no | Sent as the `Origin` header on the server's KMS, bundler and paymaster calls. Must be on the project's allowlist. Default is `NEXT_PUBLIC_APP_URL` |
| `QSTASH_TOKEN` | for delays | From the Upstash console |
| `QSTASH_CURRENT_SIGNING_KEY` | for delays | From the Upstash console |
| `QSTASH_NEXT_SIGNING_KEY` | for delays | From the Upstash console |
| `QSTASH_RECEIVE_URL` | for delays | Public origin of this app, with no path |

The three optional `SERVER_WALLET_*` hosts let the server wallet use a different project or
environment than the browser wallet.

## Run it locally

1. Fill in the variables above.
2. Start the demo with `pnpm --filter @zerodev/signer-demo dev`.
3. Sign in, open the Mint or Batch tab on Sepolia or Arbitrum Sepolia, and tick the checkbox.

Delays need one more step, because QStash calls back over the internet and cannot reach localhost:

1. Run `cloudflared tunnel --url http://localhost:3000`.
2. Put the printed `https://….trycloudflare.com` URL in `QSTASH_RECEIVE_URL`.
3. Wait about a minute before the first scheduled send. QStash looks up the hostname when it
   accepts a message, and a new tunnel hostname takes a few seconds to appear in DNS.

## Limits of the demo

- **Testnets only.** `demoChains.ts` refuses every other chain on both sides.
- **One process.** The send queue and the delivery outcomes live in process memory. On a host that
  runs several instances, such as Vercel, two sends for one account can still collide, and the jobs
  list can show a delivered job without its transaction hash.
- **Any wallet may use the backend.** `execute` and `schedule` check that a request comes from the
  account in its approval. They do not check which accounts may use the demo, so anyone who signs in
  can spend the project's sponsored gas and QStash messages on their own account.
- **Open job routes.** `jobs`, `cancel` and `run-now` have no check. The jobs list shows every
  visitor's jobs, and anyone can cancel a waiting job or run it early.
- **Receive URL must match.** `receive` verifies the QStash signature against
  `QSTASH_RECEIVE_URL`. If QStash calls a different domain than the one configured, the check
  fails with `invalid QStash signature`.
