import { type Abi, type Address, parseAbi } from "viem";
import { arbitrumSepolia, sepolia } from "viem/chains";

/**
 * Registry of test contracts deployed for the Testing Lab.
 *
 * This is the SINGLE SOURCE OF TRUTH for the addresses/ABIs used by the
 * Contracts tab — both the balances panel and the interaction test cases read
 * from here. When another project deploys a new test contract, add an entry
 * below (and export a typed const like `TEST_ERC20` if an interaction case
 * needs its ABI with literal types). Everything downstream picks it up.
 */

/**
 * The chains every entry in `TEST_CONTRACTS` is deployed on. Same source on
 * both, but each is an independent deployment — mints, `imageURI` and `message`
 * do not carry across.
 */
export const TEST_CONTRACT_CHAINS = [arbitrumSepolia, sepolia] as const;

export type TestContractKind = "erc20" | "erc721" | "erc1155" | "custom";

export interface TestContract {
  /** Stable key, used for React keys and lookups. */
  key: string;
  /** Human-readable name shown in the UI. */
  name: string;
  kind: TestContractKind;
  /** Deployment address per chain id. */
  addresses: Record<number, Address>;
  /** Full ABI (reads + writes). */
  abi: Abi;
}

/** The deployment on `chainId`, or undefined if there isn't one. */
export const addressOn = (
  contract: { addresses: Record<number, Address> },
  chainId: number | undefined,
): Address | undefined =>
  chainId === undefined ? undefined : contract.addresses[chainId];

export const isTestContractChain = (chainId: number | undefined): boolean =>
  TEST_CONTRACT_CHAINS.some((chain) => chain.id === chainId);

/** For prose: "Arbitrum Sepolia or Sepolia". */
export const TEST_CONTRACT_CHAIN_NAMES = TEST_CONTRACT_CHAINS.map(
  (chain) => chain.name,
).join(" or ");

/** ABI for the deployed test ERC20 (reads + the writes exercised by the lab). */
export const testErc20Abi = parseAbi([
  // reads
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function totalSupply() view returns (uint256)",
  "function balanceOf(address account) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  // writes
  "function mint(address to, uint256 amount)",
  "function approve(address spender, uint256 value) returns (bool)",
  "function transfer(address to, uint256 value) returns (bool)",
  "function transferFrom(address from, address to, uint256 value) returns (bool)",
]);

/**
 * Test ERC20. Exported as a typed const so interaction
 * cases (e.g. Erc20ContractTest) get literal ABI types for `writeContract`.
 */
export const TEST_ERC20 = {
  key: "test-erc20",
  name: "Test ERC20",
  kind: "erc20" as const,
  addresses: {
    [arbitrumSepolia.id]: "0x7358eca9B17E833F09E911F46b6AC2cD96c7C806" as Address,
    [sepolia.id]: "0x05358932e81cc0e8324d39187fe8fce0672f1f06" as Address,
  },
  abi: testErc20Abi,
};

/** ABI for the deployed test ERC721 (reads + the writes exercised by the lab). */
export const testErc721Abi = parseAbi([
  // reads
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function balanceOf(address owner) view returns (uint256)",
  "function ownerOf(uint256 tokenId) view returns (address)",
  "function tokenURI(uint256 tokenId) view returns (string)",
  "function imageURI() view returns (string)",
  "function getApproved(uint256 tokenId) view returns (address)",
  "function isApprovedForAll(address owner, address operator) view returns (bool)",
  // writes (mint + setImageURI are open, no access control; ids auto-increment)
  "function mint(address to) returns (uint256)",
  "function setImageURI(string uri)",
  "function approve(address to, uint256 tokenId)",
  "function setApprovalForAll(address operator, bool approved)",
  "function transferFrom(address from, address to, uint256 tokenId)",
  "function safeTransferFrom(address from, address to, uint256 tokenId)",
]);

/**
 * Test ERC721 (Test NFT / TNFT) — fully on-chain metadata
 * (base64 data URI) pointing at one shared IPFS image (settable via
 * `setImageURI`). Exported as a typed const so interaction cases get literal
 * ABI types for `writeContract`.
 */
export const TEST_ERC721 = {
  key: "test-erc721",
  name: "Test NFT (TNFT)",
  kind: "erc721" as const,
  addresses: {
    [arbitrumSepolia.id]: "0xc707054cdc1930Eab467F4Edce7443cB45505d57" as Address,
    [sepolia.id]: "0xf29d9b0c4d5ad90722019ff6336c94cb889f0f98" as Address,
  },
  abi: testErc721Abi,
};

/**
 * ABI for the minimal HelloWorld contract — the "arbitrary contract call" UI
 * case. `setMessage` is a plain non-token write, so the review popup renders
 * its generic call view; `MessageSet` gives an event to observe after a write.
 */
export const helloWorldAbi = parseAbi([
  "function message() view returns (uint256)",
  "function readMessage() view returns (uint256)",
  "function setMessage(uint256 newMessage)",
  "event MessageSet(uint256 indexed message)",
]);

/** Minimal custom contract (arbitrary contract call). */
export const TEST_HELLO_WORLD = {
  key: "test-helloworld",
  name: "HelloWorld",
  kind: "custom" as const,
  addresses: {
    [arbitrumSepolia.id]: "0x675b6783E57FbE73207da8b73dDDad7CAd74d6f1" as Address,
    [sepolia.id]: "0x19e1b5c5e4e777e4ad6b5e0a62f4b7385fbbfd24" as Address,
  },
  abi: helloWorldAbi,
};

/**
 * ABI for RevertAfter — a call that passes gas estimation and reverts once
 * mined. `revertAfter(deadline)` reverts when `block.timestamp > deadline`, so
 * passing the latest block's timestamp succeeds in simulation (run against
 * that block) and fails in the later block that mines it.
 */
export const revertAfterAbi = parseAbi([
  "function revertAfter(uint256 deadline)",
  "event Passed(address indexed caller, uint256 deadline, uint256 timestamp)",
  "error DeadlinePassed(uint256 deadline, uint256 timestamp)",
]);

/** Produces a transaction that fails on chain (the history's "Failed" state). */
export const TEST_REVERT_AFTER = {
  key: "test-revert-after",
  name: "RevertAfter",
  kind: "custom" as const,
  addresses: {
    [arbitrumSepolia.id]: "0xBF750314623f3e4196f1b3Ed03ea9d996474d4B7" as Address,
    [sepolia.id]: "0x3cC48D841C10AFe815b0EA61623e2FB05987e087" as Address,
  },
  abi: revertAfterAbi,
};

/** ABI for TestERC1155: open mints plus the standard ERC-1155 writes. */
export const testErc1155Abi = parseAbi([
  "function balanceOf(address account, uint256 id) view returns (uint256)",
  "function balanceOfBatch(address[] accounts, uint256[] ids) view returns (uint256[])",
  "function isApprovedForAll(address account, address operator) view returns (bool)",
  "function mint(address to, uint256 id, uint256 amount)",
  "function mintBatch(address to, uint256[] ids, uint256[] amounts)",
  "function safeTransferFrom(address from, address to, uint256 id, uint256 value, bytes data)",
  "function safeBatchTransferFrom(address from, address to, uint256[] ids, uint256[] values, bytes data)",
  "function setApprovalForAll(address operator, bool approved)",
]);

/** ERC-1155 for single transfer, batch transfer and approval-for-all rows. */
export const TEST_ERC1155 = {
  key: "test-erc1155",
  name: "Test ERC1155",
  kind: "erc1155" as const,
  addresses: {
    [arbitrumSepolia.id]: "0x3Ce4EC21D334779b1Eb4a12fEaC83F88B4f9B526" as Address,
    [sepolia.id]: "0x5AD2e689d1a4676c89241B509Cc482De1C63eb1A" as Address,
  },
  abi: testErc1155Abi,
};

/**
 * ABI for WETH9 and TestWETH9, our port of it: wrap and unwrap emit only
 * Deposit and Withdrawal, never Transfer.
 */
export const testWethAbi = parseAbi([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function balanceOf(address account) view returns (uint256)",
  "function deposit() payable",
  "function withdraw(uint256 wad)",
  "event Deposit(address indexed dst, uint256 wad)",
  "event Withdrawal(address indexed src, uint256 wad)",
]);

/**
 * TestWETH9 (TWETH), a test contract and not the official WETH. Indexers do not
 * recognise it, so its wraps and unwraps show only the ETH side.
 */
export const TWETH_ADDRESSES: Record<number, Address> = {
  [arbitrumSepolia.id]: "0xB25A6ae8F5a08525d99AB2e1832f11979Dc8d84e",
  [sepolia.id]: "0xB3014322d933d5b396575Ba30EBddBC5CE89d659",
};

/**
 * Wrapped Ether for deposit and withdraw rows: the canonical WETH on Sepolia,
 * TWETH on Arbitrum Sepolia.
 */
export const TEST_WETH = {
  key: "test-weth",
  name: "Wrapped Ether",
  kind: "erc20" as const,
  addresses: {
    [arbitrumSepolia.id]: TWETH_ADDRESSES[arbitrumSepolia.id],
    [sepolia.id]: "0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14" as Address,
  },
  abi: testWethAbi,
};

/** ABI for TestBurnableERC20: the test ERC20 plus burn. */
export const testBurnableErc20Abi = parseAbi([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function balanceOf(address account) view returns (uint256)",
  "function mint(address to, uint256 amount)",
  "function approve(address spender, uint256 value) returns (bool)",
  "function burn(uint256 value)",
]);

/** Burnable Test Token (BTST), for burn rows and one side of TestSwap. */
export const TEST_BURNABLE_ERC20 = {
  key: "test-burnable-erc20",
  name: "Burnable Test Token (BTST)",
  kind: "erc20" as const,
  addresses: {
    [arbitrumSepolia.id]: "0x5b34Bb4cfeb4530D70Ca79eF7F5cD4Cb872a6247" as Address,
    [sepolia.id]: "0xc707054cdc1930Eab467F4Edce7443cB45505d57" as Address,
  },
  abi: testBurnableErc20Abi,
};

/**
 * ABI for TestSwap: fixed 1:1 between TST and BTST, paid out of the pool's
 * reserves so the caller sees a Transfer out and a Transfer in.
 */
export const testSwapAbi = parseAbi([
  "function tokenA() view returns (address)",
  "function tokenB() view returns (address)",
  "function swap(address tokenIn, uint256 amountIn) returns (uint256 amountOut)",
  "event Swap(address indexed sender, address indexed tokenIn, address indexed tokenOut, uint256 amountIn, uint256 amountOut)",
]);

/** Two-sided trade between TEST_ERC20 (TST) and TEST_BURNABLE_ERC20 (BTST). */
export const TEST_SWAP = {
  key: "test-swap",
  name: "TestSwap (TST/BTST)",
  kind: "custom" as const,
  addresses: {
    [arbitrumSepolia.id]: "0x5aeB8a784F3e1414fc84ECC6B59E2c0A59e52432" as Address,
    [sepolia.id]: "0x5b34Bb4cfeb4530D70Ca79eF7F5cD4Cb872a6247" as Address,
  },
  abi: testSwapAbi,
};

/** ABI for TestPayable: a call that carries ETH and emits an event. */
export const testPayableAbi = parseAbi([
  "function pay(string memo) payable",
  "event Paid(address indexed payer, uint256 value, string memo)",
]);

/** A contract call that moves value. */
export const TEST_PAYABLE = {
  key: "test-payable",
  name: "TestPayable",
  kind: "custom" as const,
  addresses: {
    [arbitrumSepolia.id]: "0xc2B25F333BedFD66B1C352fbe496e616f0701b22" as Address,
    [sepolia.id]: "0xBF750314623f3e4196f1b3Ed03ea9d996474d4B7" as Address,
  },
  abi: testPayableAbi,
};

/**
 * The NFT `zerodev-signer-demo` mints against, kept so the lab exercises the
 * same target the demo did rather than only the lab's own ERC721.
 *
 * Deliberately outside `TEST_CONTRACTS`: that registry is single-chain
 * (`TEST_CONTRACTS_CHAIN`) and this is deployed per chain, so it can't be
 * described by a `TestContract` entry.
 */
export const demoNftAbi = parseAbi([
  "function balanceOf(address owner) external view returns (uint256 balance)",
  "function mint(address _to) public",
  "event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)",
]);

export const DEMO_NFT_ADDRESSES: Record<number, Address> = {
  [sepolia.id]: "0x34bE7f35132E97915633BC1fc020364EA5134863" as Address,
  [arbitrumSepolia.id]: "0x4eae0b2130d5c3be154ebc851cd1dc0cc694b808" as Address,
};

/** All deployed test contracts. Add new deployments here. */
export const TEST_CONTRACTS: TestContract[] = [
  TEST_ERC20,
  TEST_ERC721,
  TEST_HELLO_WORLD,
  TEST_REVERT_AFTER,
  TEST_ERC1155,
  TEST_WETH,
  TEST_BURNABLE_ERC20,
  TEST_SWAP,
  TEST_PAYABLE,
];

export const getContractsByKind = (kind: TestContractKind): TestContract[] =>
  TEST_CONTRACTS.filter((contract) => contract.kind === kind);
