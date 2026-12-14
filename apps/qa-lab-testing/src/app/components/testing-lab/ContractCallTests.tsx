"use client";

import { AlertCircle } from "lucide-react";
import { type ReactNode, useState } from "react";
import { type Address, parseEther, parseUnits } from "viem";
import { useAccount, useWriteContract } from "wagmi";
import { cn } from "../../lib/utils";
import {
  addressOn,
  TEST_BURNABLE_ERC20,
  TEST_CONTRACT_CHAIN_NAMES,
  TEST_ERC20,
  TEST_ERC1155,
  TEST_PAYABLE,
  TEST_SWAP,
  TEST_WETH,
  TWETH_ADDRESSES,
} from "./contracts";
import { ClearRunsButton, type TxRun, TxRunList, useTxRuns } from "./txRuns";

/**
 * Contract-call cases: ERC-1155 transfers and approval, WETH wrap/unwrap, a
 * two-sided swap, a burn, and a payable call. Every button sends one
 * transaction.
 */

const TOKEN_DECIMALS = 18;

function CaseCard({
  testId,
  title,
  address,
  description,
  runs,
  onClear,
  children,
}: {
  testId: string;
  title: string;
  address: Address | undefined;
  description: ReactNode;
  runs: TxRun[];
  onClear: () => void;
  children: ReactNode;
}) {
  const { chain } = useAccount();
  return (
    <div
      className="flex h-full flex-col rounded-lg border border-gray-200 bg-white p-4 sm:p-5"
      data-testid={`case-${testId}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-gray-900">{title}</h3>
          <p className="mt-1 text-sm text-gray-500">
            {description} Contract:{" "}
            <code className="break-all" data-testid={`${testId}-address`}>
              {address ?? "—"}
            </code>
          </p>
        </div>
        {runs.length > 0 && <ClearRunsButton onClear={onClear} />}
      </div>

      {!address && (
        <div
          className="mt-4 flex items-start gap-2 rounded-lg border border-yellow-100 bg-yellow-50 px-3 py-2.5"
          data-testid={`${testId}-unsupported-chain`}
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-yellow-600" />
          <p className="text-sm text-yellow-700">
            Not deployed on {chain?.name ?? "this chain"}. Switch the
            wallet&apos;s network to {TEST_CONTRACT_CHAIN_NAMES}.
          </p>
        </div>
      )}

      <div className="mt-4 space-y-3">{children}</div>
      <div aria-hidden className="grow" />
      <TxRunList runs={runs} />
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  testId,
  mono,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  testId: string;
  mono?: boolean;
}) {
  return (
    <div>
      <label className="mb-1.5 block text-sm font-medium text-gray-700">
        {label}
      </label>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        spellCheck={false}
        data-testid={testId}
        className={cn(
          "w-full rounded-lg border border-gray-200 px-4 py-2.5 text-sm text-gray-900",
          mono && "font-mono",
          "focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent",
        )}
      />
    </div>
  );
}

function Actions({
  disabled,
  actions,
}: {
  disabled: boolean;
  actions: { label: string; testId: string; onClick: () => void }[];
}) {
  return (
    <div className="grid grid-cols-2 gap-2 pt-1">
      {actions.map((action) => (
        <button
          key={action.testId}
          onClick={action.onClick}
          disabled={disabled}
          data-testid={action.testId}
          className={cn(
            "w-full py-2.5 px-3 rounded-lg font-semibold text-sm transition-all duration-200 cursor-pointer",
            "border border-gray-950 bg-gray-950 text-white hover:bg-black hover:shadow-sm",
            "disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-gray-950",
          )}
        >
          {action.label}
        </button>
      ))}
    </div>
  );
}

const notDeployed = (name: string, chainName: string | undefined) =>
  new Error(`${name} is not deployed on ${chainName ?? "this chain"}`);

/** ERC-1155: mint, single transfer, batch transfer (ids id and id+1), approval for all. */
export function Erc1155Test() {
  const { address: account, chain } = useAccount();
  const { writeContractAsync } = useWriteContract();
  const { runs, track, clear } = useTxRuns();
  const [to, setTo] = useState("");
  const [operator, setOperator] = useState("");
  const [id, setId] = useState("1");
  const [amount, setAmount] = useState("1");

  const contract = addressOn(TEST_ERC1155, chain?.id);
  const base = () => {
    if (!contract || !account) throw notDeployed("TestERC1155", chain?.name);
    return { address: contract, abi: TEST_ERC1155.abi } as const;
  };
  const ids = () => [BigInt(id), BigInt(id) + 1n];
  const amounts = () => [BigInt(amount), BigInt(amount)];

  return (
    <CaseCard
      testId="erc1155"
      title="ERC-1155 transfers and approval"
      address={contract}
      description="Mint to yourself first. Batch uses ids id and id+1; amounts are raw units."
      runs={runs}
      onClear={clear}
    >
      <div className="grid grid-cols-2 gap-2">
        <Field label="id" value={id} onChange={setId} testId="erc1155-id" />
        <Field
          label="amount"
          value={amount}
          onChange={setAmount}
          testId="erc1155-amount"
        />
      </div>
      <Field label="to" value={to} onChange={setTo} testId="erc1155-to" mono />
      <Field
        label="operator"
        value={operator}
        onChange={setOperator}
        testId="erc1155-operator"
        mono
      />
      <Actions
        disabled={!contract}
        actions={[
          {
            label: "Mint batch to me",
            testId: "erc1155-mint",
            onClick: () =>
              track(`mintBatch(me, ids ${id} and ${id}+1, ${amount} each)`, () =>
                writeContractAsync({
                  ...base(),
                  functionName: "mintBatch",
                  args: [account as Address, ids(), amounts()],
                }),
              ),
          },
          {
            label: "Transfer single",
            testId: "erc1155-transfer-single",
            onClick: () =>
              track(`safeTransferFrom(me, ${to}, ${id}, ${amount})`, () =>
                writeContractAsync({
                  ...base(),
                  functionName: "safeTransferFrom",
                  args: [
                    account as Address,
                    to as Address,
                    BigInt(id),
                    BigInt(amount),
                    "0x",
                  ],
                }),
              ),
          },
          {
            label: "Transfer batch",
            testId: "erc1155-transfer-batch",
            onClick: () =>
              track(`safeBatchTransferFrom(me, ${to}, ids ${id} and ${id}+1)`, () =>
                writeContractAsync({
                  ...base(),
                  functionName: "safeBatchTransferFrom",
                  args: [account as Address, to as Address, ids(), amounts(), "0x"],
                }),
              ),
          },
          {
            label: "Approve for all",
            testId: "erc1155-approve-all",
            onClick: () =>
              track(`setApprovalForAll(${operator}, true)`, () =>
                writeContractAsync({
                  ...base(),
                  functionName: "setApprovalForAll",
                  args: [operator as Address, true],
                }),
              ),
          },
        ]}
      />
    </CaseCard>
  );
}

/** WETH: wrap with deposit(), unwrap with withdraw(). */
export function WethWrapTest() {
  const { chain } = useAccount();
  const { writeContractAsync } = useWriteContract();
  const { runs, track, clear } = useTxRuns();
  const [amount, setAmount] = useState("0.0001");

  const contract = addressOn(TEST_WETH, chain?.id);
  const base = () => {
    if (!contract) throw notDeployed("WETH", chain?.name);
    return { address: contract, abi: TEST_WETH.abi } as const;
  };
  const isTweth = contract !== undefined && contract === addressOn({ addresses: TWETH_ADDRESSES }, chain?.id);
  const events = "Wrap emits Deposit, unwrap emits Withdrawal, neither emits Transfer.";

  return (
    <CaseCard
      testId="weth"
      title={isTweth ? "Wrap and unwrap (TWETH)" : "Wrap and unwrap (WETH)"}
      address={contract}
      description={isTweth ? `TWETH is a test contract, not the official WETH. ${events}` : events}
      runs={runs}
      onClear={clear}
    >
      <Field
        label="amount (ETH)"
        value={amount}
        onChange={setAmount}
        testId="weth-amount"
      />
      <Actions
        disabled={!contract}
        actions={[
          {
            label: "Wrap",
            testId: "weth-wrap",
            onClick: () =>
              track(`deposit() ${amount} ETH`, () =>
                writeContractAsync({
                  ...base(),
                  functionName: "deposit",
                  value: parseEther(amount),
                }),
              ),
          },
          {
            label: "Unwrap",
            testId: "weth-unwrap",
            onClick: () =>
              track(`withdraw(${amount})`, () =>
                writeContractAsync({
                  ...base(),
                  functionName: "withdraw",
                  args: [parseEther(amount)],
                }),
              ),
          },
        ]}
      />
    </CaseCard>
  );
}

/** Swap TST and BTST 1:1. Mint and approve the input token before swapping. */
export function SwapTest() {
  const { address: account, chain } = useAccount();
  const { writeContractAsync } = useWriteContract();
  const { runs, track, clear } = useTxRuns();
  const [direction, setDirection] = useState<"tst" | "btst">("tst");
  const [amount, setAmount] = useState("1");

  const swap = addressOn(TEST_SWAP, chain?.id);
  const input = direction === "tst" ? TEST_ERC20 : TEST_BURNABLE_ERC20;
  const inputAddress = addressOn(input, chain?.id);
  const inputSymbol = direction === "tst" ? "TST" : "BTST";
  const outputSymbol = direction === "tst" ? "BTST" : "TST";
  const value = () => parseUnits(amount, TOKEN_DECIMALS);
  const ready = () => {
    if (!swap || !inputAddress || !account) {
      throw notDeployed("TestSwap", chain?.name);
    }
    return { swap, inputAddress, account };
  };

  return (
    <CaseCard
      testId="swap"
      title={`Swap ${inputSymbol} → ${outputSymbol}`}
      address={swap}
      description="Fixed 1:1, paid from the pool's reserves. Mint and approve, then swap."
      runs={runs}
      onClear={clear}
    >
      <div>
        <label className="mb-1.5 block text-sm font-medium text-gray-700">
          Direction
        </label>
        <select
          value={direction}
          onChange={(e) => setDirection(e.target.value as "tst" | "btst")}
          data-testid="swap-direction"
          className={cn(
            "w-full rounded-lg border border-gray-200 bg-white px-4 py-2.5 text-sm text-gray-900 cursor-pointer",
            "focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent",
          )}
        >
          <option value="tst">TST → BTST</option>
          <option value="btst">BTST → TST</option>
        </select>
      </div>
      <Field
        label={`amount (${inputSymbol})`}
        value={amount}
        onChange={setAmount}
        testId="swap-amount"
      />
      <Actions
        disabled={!swap}
        actions={[
          {
            label: `Mint ${inputSymbol}`,
            testId: "swap-mint",
            onClick: () =>
              track(`mint ${amount} ${inputSymbol}`, () => {
                const r = ready();
                return writeContractAsync({
                  address: r.inputAddress,
                  abi: TEST_ERC20.abi,
                  functionName: "mint",
                  args: [r.account, value()],
                });
              }),
          },
          {
            label: `Approve ${inputSymbol}`,
            testId: "swap-approve",
            onClick: () =>
              track(`approve(swap, ${amount} ${inputSymbol})`, () => {
                const r = ready();
                return writeContractAsync({
                  address: r.inputAddress,
                  abi: TEST_ERC20.abi,
                  functionName: "approve",
                  args: [r.swap, value()],
                });
              }),
          },
          {
            label: "Swap",
            testId: "swap-submit",
            onClick: () =>
              track(`swap ${amount} ${inputSymbol} → ${outputSymbol}`, () => {
                const r = ready();
                return writeContractAsync({
                  address: r.swap,
                  abi: TEST_SWAP.abi,
                  functionName: "swap",
                  args: [r.inputAddress, value()],
                });
              }),
          },
        ]}
      />
    </CaseCard>
  );
}

/** Burn BTST. Mint some first. */
export function BurnTest() {
  const { address: account, chain } = useAccount();
  const { writeContractAsync } = useWriteContract();
  const { runs, track, clear } = useTxRuns();
  const [amount, setAmount] = useState("1");

  const contract = addressOn(TEST_BURNABLE_ERC20, chain?.id);
  const base = () => {
    if (!contract || !account) throw notDeployed("BTST", chain?.name);
    return { address: contract, abi: TEST_BURNABLE_ERC20.abi } as const;
  };
  const value = () => parseUnits(amount, TOKEN_DECIMALS);

  return (
    <CaseCard
      testId="burn"
      title="Burn (BTST)"
      address={contract}
      description="burn(amount) sends the tokens to the zero address."
      runs={runs}
      onClear={clear}
    >
      <Field
        label="amount (BTST)"
        value={amount}
        onChange={setAmount}
        testId="burn-amount"
      />
      <Actions
        disabled={!contract}
        actions={[
          {
            label: "Mint BTST",
            testId: "burn-mint",
            onClick: () =>
              track(`mint ${amount} BTST`, () =>
                writeContractAsync({
                  ...base(),
                  functionName: "mint",
                  args: [account as Address, value()],
                }),
              ),
          },
          {
            label: "Burn",
            testId: "burn-submit",
            onClick: () =>
              track(`burn(${amount})`, () =>
                writeContractAsync({
                  ...base(),
                  functionName: "burn",
                  args: [value()],
                }),
              ),
          },
        ]}
      />
    </CaseCard>
  );
}

/** A contract call carrying ETH: pay(memo) keeps the value and emits Paid. */
export function PayableCallTest() {
  const { chain } = useAccount();
  const { writeContractAsync } = useWriteContract();
  const { runs, track, clear } = useTxRuns();
  const [amount, setAmount] = useState("0.0001");
  const [memo, setMemo] = useState("qa-lab");

  const contract = addressOn(TEST_PAYABLE, chain?.id);

  return (
    <CaseCard
      testId="payable"
      title="Payable call (TestPayable)"
      address={contract}
      description="pay(memo) with ETH attached: a contract call that also moves value."
      runs={runs}
      onClear={clear}
    >
      <Field
        label="value (ETH)"
        value={amount}
        onChange={setAmount}
        testId="payable-amount"
      />
      <Field label="memo" value={memo} onChange={setMemo} testId="payable-memo" />
      <Actions
        disabled={!contract}
        actions={[
          {
            label: "Pay",
            testId: "payable-submit",
            onClick: () =>
              track(`pay("${memo}") ${amount} ETH`, () => {
                if (!contract) throw notDeployed("TestPayable", chain?.name);
                return writeContractAsync({
                  address: contract,
                  abi: TEST_PAYABLE.abi,
                  functionName: "pay",
                  args: [memo],
                  value: parseEther(amount),
                });
              }),
          },
        ]}
      />
    </CaseCard>
  );
}
