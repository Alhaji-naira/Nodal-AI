# Nodal AI

[![CI](https://github.com/Nodal-stellar/Nodal-AI/actions/workflows/ci.yml/badge.svg)](https://github.com/Nodal-stellar/Nodal-AI/actions/workflows/ci.yml)

<p align="center"><img src="./docs/public/logo.png" alt="Nodal AI logo" width="96"></p>

**A Stellar payment kit for AI agents, with spending limits, human approvals and a kill switch.**

- **Safe spending controls:** per-asset rolling limits, a mainnet cap, human approval and a kill switch for agent tasks. Direct `fetchPaid()` x402 calls enforce spending limits only ([details](./docs/reference/operations.md)).
- **Agent payments:** x402 buyer and seller, plus MPP Charge ([details](./docs/reference/protocols.md)).
- **MCP-ready:** expose the agent's tools to Claude Desktop, Cursor and other MCP clients ([guide](./docs/guide/mcp.md)).

## Quickstart

Needs Node.js 22+ and Git. Use a testnet key only.

```bash
git clone https://github.com/Nodal-stellar/Nodal-AI.git
cd Nodal-AI
npm install --legacy-peer-deps
npm run setup                               # writes .env (choose testnet)
npx -y tsx scripts/examples/check_balance.ts
```

Create and fund a testnet key in [Stellar Lab](https://lab.stellar.org/account/create).

## Documentation

| Topic | Where |
|---|---|
| Documentation site | [https://nodal-stellar.github.io/Nodal-AI](https://nodal-stellar.github.io/Nodal-AI/) |
| Setup, Docker, testing | [Setup](./docs/reference/setup.md) |
| Limits, approvals, kill switch, mainnet checklist | [Security and operations](./docs/reference/operations.md) |
| x402, MPP, SEP-31 | [Payment protocols](./docs/reference/protocols.md) |
| Runnable examples | [Examples](./docs/reference/examples.md) |
| Nodal vs other agent kits | [Comparison](./docs/guide/comparison.md) |
| Design and terms | [Architecture](./ARCHITECTURE.md), [Glossary](./GLOSSARY.md) |

## AI & Automation

Features that let an AI client, an LLM, or an on-chain event drive the agent. Each links to a full guide. Read [AI Payment Safety](./docs/guide/ai-safety.md) before you enable payments on any of them.

| Feature | Status | Guide |
|---|---|---|
| [MCP server](#mcp-server) | 🧪 Experimental | [docs/guide/mcp.md](./docs/guide/mcp.md), [client tutorial](./docs/tutorials/mcp-client.md) |
| [Triggers](#triggers) | 🧪 Experimental | [docs/guide/triggers.md](./docs/guide/triggers.md), [escrow walkthrough](./docs/tutorials/trigger-escrow-release.md) |
| [Natural-language planning](#natural-language-planning) | 🧪 Experimental | [docs/guide/planning.md](./docs/guide/planning.md) |
| [Approval decisions](#approval-decisions) | Available | [docs/guide/approvals.md](./docs/guide/approvals.md) |
| [MPP Charge](./docs/reference/protocols.md#mpp-charge-facilitator-free-payments) | Available (client) | [docs/guide/mpp.md](./docs/guide/mpp.md) |
| [MPP Session](./docs/reference/protocols.md#mpp-session) | 🧪 Prototype, moves no funds | [docs/guide/mpp.md](./docs/guide/mpp.md#session) |

### MCP Server

> 🧪 **Experimental.** Start on testnet with payments off and the kill switch on, as below.

Expose agent tools to Claude Desktop, Cursor, and other MCP clients.

```bash
npm run build
node dist/backend/mcp/index.js
```

```json
{
  "mcpServers": {
    "nodal-ai": {
      "command": "node",
      "args": ["/absolute/path/to/Nodal-AI/dist/backend/mcp/index.js"],
      "env": {
        "MCP_ALLOW_PAYMENTS": "false",
        "PAUSED": "true",
        "STELLAR_NETWORK": "testnet",
        "HORIZON_URL": "https://horizon-testnet.stellar.org",
        "SOROBAN_RPC_URL": "https://soroban-testnet.stellar.org",
        "AGENT_SECRET_KEY": "S...",
        "X402_ASSET_ISSUER": "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
      }
    }
  }
}
```

Config: `MCP_TRANSPORT`, `MCP_ALLOW_PAYMENTS`, `MCP_PORT`, `MCP_HOST`, `MCP_API_TOKEN`, `MCP_MAX_BODY_BYTES`. [Guide](./docs/guide/mcp.md) · [Client tutorial](./docs/tutorials/mcp-client.md)

### Triggers

> 🧪 **Experimental.** A library API; the agent process does not start triggers itself.

Run a task when a payment arrives. Always filter by issuer as well as asset code.

```typescript
import { PayFiAgent } from "./backend/agent";
import { TriggerManager } from "./backend/triggers";

const manager = new TriggerManager(new PayFiAgent());
await manager.createTrigger({
  source: "payment",
  filter: {
    assetCode: "USDC",
    assetIssuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
    minAmount: "25",
  },
  task: {
    type: "stellar_payment",
    payload: { destination: "G...", amount: "1" },
    requireApproval: true,
  },
});
```

Config: `TRIGGER_ALLOW_PAYMENTS`, `TRIGGER_EVENTS_RETENTION_MS`, `CONTRACT_EVENT_POLL_MS`. [Guide](./docs/guide/triggers.md) · [Escrow release walkthrough](./docs/tutorials/trigger-escrow-release.md)

### Natural-Language Planning

> 🧪 **Experimental.** LLM plans contain read-only steps only; value-moving steps are discarded.

Plan, show the summary, then execute. Without `confirm`, a plan runs immediately.

```typescript
import { PayFiAgent } from "./backend/agent";
import { createPlan, executePlan } from "./backend/executor";
import { Planner } from "./backend/planner";

const agent = new PayFiAgent();
const readPlan = await new Planner(agent).plan("Show my balances");

const payPlan = createPlan([
  { type: "stellar_payment", payload: { destination: "G...", amount: "5" } },
]);
const { status, results } = await executePlan(agent, payPlan, {
  confirm: async (summary) => askOperator(summary), // your prompt; resolve true to proceed
});
```

Config: `LLM_ENDPOINT`, `LLM_MODEL`, `LLM_API_KEY`. [Guide](./docs/guide/planning.md)

### Approval Decisions

A value-moving task is checked in this order: kill switch, destination policy, approval, spending limit. `requireApproval: true` holds a task whatever its amount; otherwise `APPROVAL_THRESHOLD` decides. An approved task goes through every other check again, so an approval cannot override a limit.

```typescript
const held = await agent.run({
  type: "stellar_payment",
  payload: { destination: "G...", amount: "5" },
  requireApproval: true,
});
const { approvalId } = held.data as { approvalId: string };
await agent.approve(approvalId, "alice"); // or agent.deny(approvalId, "alice")
```

Config: `APPROVAL_THRESHOLD`, `APPROVAL_THRESHOLDS`, `APPROVAL_TTL_MS`, `ADMIN_API_TOKEN`. [Guide](./docs/guide/approvals.md) · [HTTP API](./docs/reference/operations.md#human-in-the-loop-approvals)

---

## API Reference

### PayFiAgent

The primary integration surface for developers. Dispatch tasks to the agent via `run()` or `runSequence()`.

| Method | Input | Output | Description |
|--------|-------|--------|-------------|
| `run(task)` | `AgentTask` | `Promise<AgentResult>` | Execute a single task. Routes to the appropriate tool based on task type. |
| `runSequence(tasks)` | `AgentTask[]` | `Promise<AgentResult[]>` | Execute an ordered list of tasks sequentially, stopping on first failure. |
| `destroy()` | — | `void` | Detach all event listeners and release resources. Call when decommissioning the agent. |

### TaskType

```typescript
type TaskType = BuiltinTaskType | (string & Record<never, never>); // built-ins below, or a tool added with registerTool()
```

Each value below is a `BuiltinTaskType` wired into `PayFiAgent.run()` in `backend/agent.ts` (`tests/docs_sync.test.ts` fails if this table drifts from it). Any unrecognised type throws `"Unknown task type: <value>"` immediately at dispatch time.

| Value | Tool | Description |
|-------|------|-------------|
| `stellar_payment` | `StellarPaymentTool` | Submit a native XLM or custom Stellar asset payment via Horizon. Enforces the per-transaction `AGENT_SPENDING_LIMIT` and the mainnet spending cap before execution. |
| `soroban_invoke` | `SorobanInvokeTool` | Invoke any Soroban smart contract function. Always runs a mandatory simulation pass via Soroban RPC before broadcast; set `simulateOnly: true` for a dry-run that skips submission. |
| `x402_respond` | `X402PaymentTool` | Respond to an [x402](https://github.com/x402-foundation/x402) `402 Payment Required` challenge. Validates the challenge schema, enforces spending limits, delegates to `StellarPaymentTool`, and returns an `X402PaymentProof`. |
| `path_payment` | `PathPaymentTool` | Cross-asset path payment (strict send) routed through the Stellar DEX. |
| `fee_bump` | `FeeBumpTool` | Wrap an existing transaction in a fee-bump envelope for a sponsored retry. |
| `account_info` | `AccountInfoTool` | Fetch the agent's account balances, sequence number, and trustlines from Horizon. |
| `soroban_query` | `SorobanQueryTool` | Read-only Soroban contract state inspection. Always simulates, never broadcasts. |
| `change_trust` | `TrustlineTool` | Add or remove a custom asset trustline on the agent's account. |
| `multisig_payment` | `MultiSigPaymentTool` | Build M-of-N multisig payment transactions. Returns `unsignedXDR` until enough signatures are collected, then submits. |
| `batch_payment` | `BatchPaymentTool` | Submit up to 100 payments in a single atomic transaction envelope. Aggregate spending limit enforced. |
| `balance_check` | `BalanceCheckTool` | Query asset balances for any Stellar account (not just the agent). Read-only. |
| `dex_offer` | `DexOfferTool` | Create, update, or delete a manage-sell offer on the Stellar DEX. |
| `liquidity_pool` | `LiquidityPoolTool` | Interact with Stellar AMM liquidity pools (deposit, withdraw, query). |
| `stellar_toml` | `StellarTomlTool` | Fetch and parse a domain's SEP-1 `stellar.toml`. |
| `data_entry` | `DataEntryTool` | Set, delete, or read key-value data entries on an account. |
| `sequence_number` | `SequenceNumberTool` | Fetch or bump the agent's current sequence number. |
| `sponsored_account` | `SponsoredAccountTool` | Create a new Stellar account with sponsored reserves. |
| `anchor_quote` | `AnchorQuoteTool` | Fetch an SEP-38 quote from an anchor for asset conversion. |
| `nano_payment` | `NanoPaymentTool` | Send a feeless Nano micro-payment (raw units). |
| `soroban_deploy` | `SorobanDeployTool` | Upload WASM bytecode and instantiate Soroban smart contracts. |
| `swap` | `SwapTool` | Perform atomic DEX asset swaps via strict-send path payments, with a slippage bound. |
| `account_history` | `AccountHistoryTool` | Fetch paginated payment history for a Stellar account. Read-only. |
| `set_options` | `SetOptionsTool` | Manage account flags, thresholds, signers, and home domain via the `setOptions` operation. |
| `soroban_event_query` | `SorobanEventIndexerTool` | Query historical Soroban contract events by ledger range and topic filters. Read-only. |
| `stellar_identity_auth` | `StellarIdentityTool` | Perform SEP-10 Web Auth challenge-response authentication with an anchor and obtain a JWT. |
| `friendbot` | `FriendBotTool` | Request test account funding on testnet or futurenet via Friendbot. Not available on mainnet. |
| `ledger_info` | `LedgerInfoTool` | Fetch the latest ledger sequence and protocol version from Soroban RPC. Cached for 6 seconds unless `forceRefresh: true`. Read-only. |
| `network_status` | `NetworkStatusTool` | Check health and latency of the configured Horizon and Soroban RPC endpoints. Read-only. |
| `offer_book` | `OfferBookTool` | Query the Stellar DEX order book for an asset pair and return bids, asks, and the top-of-book spread. Read-only. |
| `cross_border_payment` | `CrossBorderPaymentTool` | SEP-31 payment as the sending anchor: SEP-12 KYC for sender and receiver, optional SEP-38 firm quote, SEP-31 transaction, then the on-chain payment with the anchor's memo. Spending limit enforced. |
| `soroban_storage` | `SorobanStorageTool` | Read a Soroban contract's storage entry (`persistent`, `temporary`, or `instance`) and return the decoded value. Read-only. |
| `claimable_balance` | `ClaimableBalanceTool` | Create a Stellar claimable balance for one or more claimants, or claim one the agent is entitled to. Spending limit enforced on create. |

> **Standalone use:** read-only tools such as `BalanceCheckTool` (`backend/tools/BalanceCheckTool.ts`) and `SorobanQueryTool` (`backend/tools/SorobanQueryTool.ts`) can also be imported and used directly, outside the agent task loop, when you only need a query.

### AgentTask

```typescript
interface AgentTask {
  type: TaskType;
  payload: unknown;
}
```

Input wrapper for task dispatch. The `payload` shape depends on `type`:
- `stellar_payment`: `{ destination: string; amount: string; assetCode?: string; assetIssuer?: string; memo?: string }` (`destination` may be a G-address, a muxed M-address, or a federation address `name*domain.com`; a federation-required memo is attached automatically)
- `soroban_invoke`: `{ contractId: string; method: string; args: SorobanValue[]; simulateOnly?: boolean; ... }`
- `x402_respond`: `{ resource: string; amount: string; assetCode?: string; assetIssuer?: string; payTo: string; nonce: string; expiresAt: string }`
- `change_trust`: `{ assetCode: string; assetIssuer: string; action: "add" | "remove"; limit?: string }`
- `batch_payment`: `{ payments: PaymentInput[] }` (max 100 payments; aggregate spending limit enforced)
- `multisig_payment`: `{ destination: string; amount: string; assetCode?: string; assetIssuer?: string; memo?: string; additionalSigners: string[]; minSignatures: number; signatures?: string[] }`
- `dex_offer`: `{ action: "create" | "update" | "delete"; selling: Asset; buying: Asset; amount: string; price: string; offerId?: string | number }`
- `path_payment`: `{ destination: string; sendAsset: Asset; sendAmount: string; destAsset: Asset; destMinAmount?: string; maxSlippageBps?: number; path?: Asset[]; ... }` (omit `path`/`destMinAmount` to discover the best path and derive `destMinAmount` from its quote less `maxSlippageBps`, 0–1000, default 50)
- `fee_bump`: `{ innerTx: string; feeAccount: string; maxFee: string }`
- `account_info`: `{ publicKey?: string }`
- `balance_check`: `{ assetCode: string; assetIssuer?: string; publicKey?: string }`
- `soroban_query`: `{ contractId: string; method: string; args: SorobanValue[] }`
- `ledger_info`: `{ forceRefresh?: boolean }`
- `network_status`: no payload fields (pass `{}`)
- `offer_book`: `{ sellingAsset: string | { code: string; issuer?: string }; buyingAsset: string | { code: string; issuer?: string }; limit?: number }` (string assets are `"XLM"`, `"native"` or `"CODE:ISSUER"`; `limit` is 1–200)
- `soroban_storage`: `{ contractId: string; keys: unknown[]; durability?: "persistent" | "temporary" | "instance" }` (exactly one key; `durability` defaults to `"persistent"`)
- `claimable_balance`: `{ action: "create"; assetCode: string; assetIssuer?: string; amount: string; claimants: { destination: string; predicate?: ClaimPredicate }[] } | { action: "claim"; balanceId: string }` (spending limit enforced on `create`; `claim` verifies the agent is a listed claimant before submitting)
- `swap`: `{ sellAsset: { code: string; issuer?: string }; buyAsset: { code: string; issuer?: string }; sellAmount: string; maxSlippagePct: number }` (`maxSlippagePct` is 0–100)
- `account_history`: `{ publicKey?: string; limit?: number; cursor?: string; assetCode?: string }` (`limit` is 1–200, default 10, and counts *matching* payments after non-`payment` operations and the `assetCode` filter are dropped; the tool pages through Horizon to fill it, up to 5 pages per call. The result adds `pagesFetched` and `pageLimitReached` — when `pageLimitReached` is true, fewer than `limit` records does not mean history is exhausted; continue from `nextCursor`)
- `soroban_deploy`: `{ action: "upload" | "deploy"; wasm?: Buffer | string; wasmBuffer?: Buffer | string }` or `{ action: "instantiate"; wasmHash: string }` — `upload`/`deploy` require WASM bytes (a `Buffer`, file path, hex or base64 string)
- `liquidity_pool`: `{ action: "deposit"; liquidityPoolId: string; maxAmountA: string; maxAmountB: string; minPrice: string; maxPrice: string }` or `{ action: "withdraw"; liquidityPoolId: string; amount: string; minAmountA: string; minAmountB: string }` or `{ action: "info"; liquidityPoolId: string }`
- `stellar_toml`: `{ domain: string }` — fetches and parses the domain's SEP-1 `stellar.toml`
- `data_entry`: `{ action: "set"; name: string; value: string }` or `{ action: "delete"; name: string }` or `{ action: "get"; name: string; accountId?: string }` (`name` and `value` are at most 64 bytes)
- `sequence_number`: `{ action: "get"; accountId?: string }` or `{ action: "bump"; bumpTo: string | number | bigint }`
- `sponsored_account`: `{ newAccountPublicKey: string; startingBalance?: string; newAccountSignature?: string; newAccountSecret?: string }` (`startingBalance` defaults to `"0"`; supply `newAccountSecret` or a base64 `newAccountSignature` so the new account co-signs the `endSponsoringFutureReserves` operation, which the network requires)
- `cross_border_payment`: `{ anchorDomain: string; amount: string; assetCode: string; assetIssuer: string; sender: Party; receiver: Party; destinationAsset?: string; fundingMethod?: string; jwt?: string }` where `Party` is `{ customerId: string }` or `{ kyc: KycFields; type?: string }`. See [Cross-border payments (SEP-31)](./docs/reference/protocols.md#cross-border-payments-sep-31).
- `stellar_identity_auth`: `{ anchorUrl: string; publicKey?: string }` for SEP-10, or `{ homeDomain: string; contractAccount: string }` (a `C…` address) for SEP-45. Returns `{ token }`.
- `anchor_quote`: `{ anchorQuoteUrl: string; sellAsset: string; buyAsset: string; sellAmount?: string; buyAmount?: string; context?: "sep6" | "sep31"; jwtToken?: string }` (at least one of `sellAmount` / `buyAmount` is required)
- `set_options`: `{ homeDomain?: string; masterWeight?: number; lowThreshold?: number; medThreshold?: number; highThreshold?: number; setFlags?: number; clearFlags?: number; confirmLockoutRisk?: boolean; confirmAuthImmutable?: boolean }` (weights and thresholds are 0–255; `homeDomain` is at most 32 characters)
  > ⚠️ **Irreversible changes are guarded.** `masterWeight: 0` is rejected unless the account's other ed25519 signers can still meet the high threshold (pre-auth and hash-x signers don't count). Otherwise the agent would be permanently locked out of its account. `setFlags` including `AuthImmutableFlag` (`4`) is rejected because it permanently freezes the account's auth flags and blocks merging. Pass `confirmLockoutRisk: true` or `confirmAuthImmutable: true` only when you intend the irreversible outcome.

### AgentResult

```typescript
interface AgentResult {
  success: boolean;
  taskType: TaskType;
  data?: unknown;
  error?: string;
  errorType?: string;
  correlationId?: string;
  durationMs?: number;
  sequenceIndex?: number;
}
```

Task execution result. On success, `data` contains the tool's output. On failure, `error` is populated.

| Field | Present | Meaning |
|---|---|---|
| `success` | always | Whether the task completed. |
| `taskType` | always | The task type that was dispatched. |
| `data` | on success | The tool's output. |
| `error` | on failure | Failure message. For a `StructuredError` carrying context, the context is appended as `\| context: {...}` JSON — an auth rejection, for example, reports the signer that was presented and the one expected. Signing material is stripped before serialisation. |
| `errorType` | on failure | Machine-readable category (`UNAUTHORIZED_ERROR`, `TRANSACTION_FAILURE`, …) so callers can branch without string matching. |
| `correlationId` | always | Ties together every log line, persisted result, and webhook for this execution. |
| `durationMs` | usually | Wall-clock execution time. |
| `sequenceIndex` | `runSequence` only | Zero-based position of the task within the `runSequence` call. Since the sequence stops at the first failure, the last entry's `sequenceIndex` is the index of the task that failed — and it stays correct after the results are filtered or sorted, which array position does not. Absent on `run()`. |

---

## Contributing and security

See [CONTRIBUTING.md](./CONTRIBUTING.md) and [ROADMAP.md](./ROADMAP.md). Report vulnerabilities privately as described in [SECURITY.md](./SECURITY.md).

## License

[MIT](./LICENSE)
