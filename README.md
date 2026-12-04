# Drunix-hackathon

Repo for the FastrPay tokenised asset **Coordination State Engine (CSE)** and marketplace connector, built for the
**NPCI Drunix Hackathon** (Fintech Infrastructure Innovation, problem statement 2: *real-asset tokenisation:
digital tokens with smart contracts that atomically manage ownership, collateralisation, transfer and release*).

> **Confidentiality notice:** Please do not circulate or use the flows without prior information. This submission
> is made to reveal the internal work of FastrPay (a stealth startup) as a programmable payment platform. It should
> be treated confidentially or with relevant permissions. The detailed Drunix Hackathon proposal document can be made
> available on request: email [fastrpayments@gmail.com](mailto:fastrpayments@gmail.com).

## Live on Vercel

| App | Link | Source |
| --- | --- | --- |
| **FastrPay DvP demo**: DvP lifecycle, bond pricing, engine terminal | **[fastrpay-demo.vercel.app](https://fastrpay-demo.vercel.app)** | [`fastrpay-demo/`](fastrpay-demo/) |
| **To be Discussed further - FastrPay terminal**: trading-terminal UI with an embedded DvP demo for foreign currency | **[drunix-hackathon.vercel.app](https://drunix-hackathon.vercel.app)** | [`fastrpay-terminal/`](fastrpay-terminal/) |

## ▶ FastrPay DvP demo

**Live demo: [fastrpay-demo.vercel.app](https://fastrpay-demo.vercel.app)** · Source: [`fastrpay-demo/`](fastrpay-demo/)

[![FastrPay DvP lifecycle demo](fastrpay-demo/docs/images/05-sell-complete.png)](https://fastrpay-demo.vercel.app)

The demo is a browser app (React, deployable on Vercel). It shows a tokenised bond (**T2BOND** on **Drunix**)
settling delivery-versus-payment against wholesale CBDC (**wCBDC Platform**), coordinated by the **FastrPay CSE /
DCE**. Trades enter through the **Marketplace / UMI** APIs, which the app can call **live on the UMI sandbox** or
simulate locally.

| Tab | What it shows |
| --- | --- |
| **Trade Flow** | The **DvP lifecycle** for **Sell, Buy, Swap and Bid** between HDFC Bank, HSBC, Citi Bank and Bank of America. It runs six UMI calls (`ReqTransact → ReqIssue → ReqQuery → ReqSettle → ReqManage → ReqQueryTxn`). A live animation shows Earmark, LockAsset, DCE consensus, commit and proof, then Debit and SettleLeg. Request and response panels show the UMI traffic, with wallet balances and three CSE scenarios: **settles**, **quorum lost**, **lock expires**. |
| **Bond Pricing** | Kalman-filtered short rate → Vasicek model (sliders, fan chart, 100k-path Monte Carlo) → bond price → ES-driven LTV → on-chain integers (`priceE6`, `ltvBps`) → collateral loop. |
| **Engine Terminal** | The `basic_example.py` run, rebuilt from live numbers. The defaults match the recorded run: r0 7.1199%, P(0,2y) 0.86802, price 98.316, LTV 85.0%. |

Demo documentation:

- [fastrpay-demo/README.md](fastrpay-demo/README.md): quick start, commands and layout
- [docs/FEATURES.md](fastrpay-demo/docs/FEATURES.md): every feature with screenshots, plus the naming map to the workflow diagrams
- [docs/PRESENTER_GUIDE.md](fastrpay-demo/docs/PRESENTER_GUIDE.md): click-by-click script for presenting the demo in a browser
- [docs/UMI_INTEGRATION.md](fastrpay-demo/docs/UMI_INTEGRATION.md): how the UMI sandbox APIs are wired, what each step sends, and how to run live, simulated or against the local mock

### Run it locally

```bash
cd fastrpay-demo
npm install
npm run dev            # http://localhost:5173 (Simulated by default; switch to "Live UMI" in the app)
```

| Command (inside `fastrpay-demo/`) | What it does |
| --- | --- |
| `npm run dev` | App plus the `/api/umi` relay, pointed at the UMI sandbox |
| `npm run mock:umi` | Local UMI stand-in on port 5050, for rehearsals or when the sandbox is down |
| `npm run dev:mock` | App plus relay pointed at the mock (start `mock:umi` first) |
| `npm run check:umi` | Sends the six UMI calls from the command line and prints each status |
| `npm run check:quant` | Checks the pricing engine against the recorded run |
| `npm run build` | Production build in `fastrpay-demo/dist/` |

### Deploy to Vercel

The demo is deployed at **[fastrpay-demo.vercel.app](https://fastrpay-demo.vercel.app)**. To deploy your own copy:

Import this repository in Vercel, or run `npx vercel --prod` from the repo root. The root
[`vercel.json`](vercel.json) installs and builds `fastrpay-demo/` and serves `fastrpay-demo/dist`. It also deploys
[`api/umi.js`](api/umi.js), the serverless relay behind **Live UMI** mode. You can instead set
**Root Directory = `fastrpay-demo`** in Vercel; the app has its own `vercel.json` and `api/` folder.

Optional environment variables: `UMI_BASE_URL`, `UMI_TIMEOUT_MS`, `UMI_USECASE_ID` (see
[`fastrpay-demo/.env.example`](fastrpay-demo/.env.example)).

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FFastr-Payments%2FDrunix-hackathon)

## The problem

A wholesale trade spans multiple venues - custodians, independent clearing and securities institutions, regulated systems. Here we are referring to a corporate bond, that is anchored on the permissioned ledger (**Drunix**). The purchase is done using wholesale CBDC (**wCBDC**). Each system finalises its own leg, and nothing makes the two legs conditional on each
other without a custodian or escrow. Whoever moves first is exposed, and a failure on one side leaves a half-done
trade.

A trade also has to pass constraints, checks and rules along the way. These are often fragmented, and some
need cross-border authentication or authorisation. So the hard part is coordination, not execution: execution
commoditises, coordination does not.

## The solution: separation of responsibilities. abstracting coordination from execution.

The **Coordination State Engine (CSE)** decides when both legs are cleared. It runs as a network of
institution-operated **Distributed Coordination Engine (DCE)** nodes and never holds funds or assets.

1. Each system locks or earmarks its own leg in place: **Earmark** on wCBDC, **LockAsset** on Drunix.
2. The DCE nodes agree the batch by BFT quorum (2f + 1) and issue a cryptographic **proof**.
3. Each system verifies that proof before it settles: **Debit** on wCBDC, **SettleLeg** on Drunix.
4. If anything fails or the lock timer expires, everything is released: **ReleaseLock** / **ReleaseEarmark**.

A stochastic pricing engine (Kalman → Vasicek → VaR/ES) prices the bond, sets the collateral LTV and gates trade
prices. Because the DCE nodes are governed and permissioned, there is resilience, censorship resistance and no
concentration of authority. The architecture extends to other DLTs, oracles and protocols.

```mermaid
flowchart LR
  B["Buyer + Seller<br/>signed intents"] --> M["Marketplace / UMI"]
  M --> CSE["FastrPay CSE / DCE<br/>validate, BFT quorum,<br/>lock-then-commit"]
  CSE -->|"LockAsset / SettleLeg + proof"| DX["Drunix<br/>bondcc chaincode (Go)"]
  CSE -->|"Earmark / Debit + proof"| CB["wCBDC Platform"]
  PE["Pricing engine<br/>Kalman · Vasicek · VaR/ES"] -->|"UpdateRisk (oracle)"| DX
  DX -->|"price + LTV"| CSE
  DX --> POOL["Collateral pool<br/>borrow / repay / release / liquidate"]
```

### CSE state machine

```mermaid
stateDiagram-v2
  [*] --> INTENT_RECEIVED
  INTENT_RECEIVED --> VALIDATED
  INTENT_RECEIVED --> REJECTED
  VALIDATED --> BATCHED
  VALIDATED --> REJECTED
  BATCHED --> LEGS_RESERVED
  BATCHED --> ABORTING
  LEGS_RESERVED --> COMMIT_DECIDED
  LEGS_RESERVED --> ABORTING
  COMMIT_DECIDED --> SETTLED
  ABORTING --> RELEASED
  SETTLED --> [*]
  REJECTED --> [*]
  RELEASED --> [*]
```

## Workflows

### Transaction types

Every trade is between a **maker** (UMI `org1`) and a **counterparty** (UMI `org2`). The demo uses HDFC Bank, HSBC,
Citi Bank and Bank of America as example participants.

| Type | UMI offer | Asset leg (Drunix) | Cash leg (wCBDC) |
| --- | --- | --- | --- |
| **Sell** | `SELL_OFFER` | Maker delivers T2BOND units to the counterparty | Counterparty pays the maker |
| **Buy** | `BUY_ORDER` | Counterparty delivers T2BOND units to the maker | Maker pays the counterparty |
| **Swap** | `SWAP` | Bond A and bond B are exchanged | The value gap is paid in wCBDC |
| **Bid** | `BID` | Maker auctions the bond; the best bid wins it | Winning bidder pays the maker |

### DvP lifecycle: the six UMI calls

| # | UMI call | Step | What happens |
| --- | --- | --- | --- |
| 1 | `ReqTransact` | Create transaction | Marketplace records the trade (`TXN-{ACTION}-{ORG}-{YEAR}-{SEQ}`) |
| 2 | `ReqIssue` | Issue tokenized asset | T2BOND token minted on Drunix (`T2BOND-{ORG}-{YEAR}-{SEQ}`) |
| 3 | `ReqQuery` | Query asset and offer | Counterparty reads the asset and offer; the CSE checks signatures, KYC, ownership, terms and funds |
| 4 | `ReqSettle` | Atomic DvP via CSE | Earmark + LockAsset, DCE BFT quorum, commit + proof, Debit + SettleLeg |
| 5 | `ReqManage` | Mark transaction settled | Transaction status updated to settled |
| 6 | `ReqQuery` | Verify final state | Final owner, balances and proof reference read back |

### Settlement sequence (step 4)

```mermaid
sequenceDiagram
  participant M as Marketplace / UMI
  participant C as FastrPay CSE / DCE
  participant W as wCBDC Platform
  participant D as Drunix
  M->>C: ReqSettle (signed intents)
  C->>C: Validate, batch (INTENT_RECEIVED → BATCHED)
  C->>W: Earmark (cash leg)
  W-->>C: Earmark ACK
  C->>D: LockAsset (asset leg)
  D-->>C: Commit event: LOCKED
  C->>C: DCE BFT quorum (2f + 1) → commit decision + proof
  C->>W: Debit + proof
  C->>D: SettleLeg + proof
  W-->>C: Debit receipt
  D-->>C: Commit event: TRANSFERRED
  C-->>M: SETTLED + proof ref
```

### CSE scenarios

| Scenario | DCE nodes | State path | Result |
| --- | --- | --- | --- |
| **Settles** | 3 of 4 sign | `INTENT_RECEIVED → VALIDATED → BATCHED → LEGS_RESERVED → COMMIT_DECIDED → SETTLED` | Both legs settle atomically |
| **Quorum lost** | 2 of 4 sign | `INTENT_RECEIVED → VALIDATED → REJECTED` | Batch rejected before anything is locked |
| **Lock expires** | 3 of 4 sign, too late | `… → LEGS_RESERVED → ABORTING → RELEASED` | `ReleaseLock` + `ReleaseEarmark`; nobody is exposed |

### Architecture and workflow diagrams

| Diagram | |
| --- | --- |
| Marketplace DvP | [![Marketplace DvP](FastrPay-CoordinationEngine_MarketPlace_DvP.png)](FastrPay-CoordinationEngine_MarketPlace_DvP.png) |
| UMI trade workflow | [![UMI trade workflow](FastrPay-CoordinationEngine_UMI_Trade_Workflow.png)](FastrPay-CoordinationEngine_UMI_Trade_Workflow.png) |
| Sequence diagram | [![Sequence diagram](FastrPay-CoordinationEngine_Sequence_Diagram.png)](FastrPay-CoordinationEngine_Sequence_Diagram.png) |
| State machine | [![State machine](FastrPay-CoordinationEngine_StateMachine.png)](FastrPay-CoordinationEngine_StateMachine.png) |
| Deployment strategy | [![Deployment strategy](FastrPay-CoordinationEngine_Deployment_Strategy.png)](FastrPay-CoordinationEngine_Deployment_Strategy.png) |

## Repository map

| Path | What it is |
| --- | --- |
| [`fastrpay-demo/`](fastrpay-demo/) | **The FastrPay DvP demo** , live at [fastrpay-demo.vercel.app](https://fastrpay-demo.vercel.app). Trade Flow, Bond Pricing and Engine Terminal tabs, the UMI relay, the mock UMI server and docs with screenshots. |
| [`fastrpay-terminal/`](fastrpay-terminal/) | The earlier FastrPay terminal UI : a trading-terminal style front end with an embedded DvP demo for foreign currency (`src/DvPDemo.jsx`). Live at [drunix-hackathon.vercel.app](https://drunix-hackathon.vercel.app). |
| [`api/umi.js`](api/umi.js) | Vercel function used when deploying from the repo root. It re-exports `fastrpay-demo/api/umi.js`. |
| [`vercel.json`](vercel.json), [`package.json`](package.json), [`.vercelignore`](.vercelignore) | Root deployment wrapper, so Vercel builds `fastrpay-demo/` from the repo root. |
| [`Chaincode`](Chaincode) | `bondcc`, the Go chaincode for Drunix (Hyperledger Fabric 2.5 compatible). It covers asset tokens (`MintToken`, `GetToken`), KYC (`SetKYC`), the CSE proof verifier (ed25519, threshold of registered DCE nodes), DvP legs (`LockAsset`, `SettleLeg`, `ReleaseLock`) and the collateral pool (`ListAsset`, `UpdateRisk`, `LockCollateral`, `Borrow`, `Repay`, `ReleaseCollateral`, `Liquidate`). Integer-only maths and transaction-timestamp time, for determinism. |
| [`BondCCmain`](BondCCmain) | Chaincode entry point (`main` for `bondcc`). |
| [`engine.py`](engine.py) | The CSE in Python: intent → validate → BFT batch → reserve legs → commit → settle. Includes the state machine, DCE node voting, Merkle batch commitment and audit trail. |
| [`crypto.py`](crypto.py) | ed25519 helpers, the same scheme the Go chaincode verifies, so proofs can be checked on-chain. |
| `FastrPay-CoordinationEngine_*.png` | Architecture and workflow diagrams (above). |
| [`LICENSE`](LICENSE) | MIT License. |

The [`CSE` branch](https://github.com/Fastr-Payments/Drunix-hackathon/tree/CSE) holds the full Python engine
(`engine.py`, `ledgers.py`, `drunix_adapter.py`, `Reconcile.py`, `BasicExample.py`, `oracle_liquidation_demo.py`).
Each module has its own README there.

## Naming used across the repo

| Term | Meaning |
| --- | --- |
| **Marketplace / UMI** | Entry point for trades. The demo calls the UMI APIs: `ReqTransact`, `ReqIssue`, `ReqQuery`, `ReqSettle`, `ReqManage`. |
| **CSE** | Coordination State Engine: decides when both legs may settle; never holds funds or assets. |
| **DCE** | Distributed Coordination Engine node: one per institution; nodes vote on each batch by BFT quorum. |
| **Drunix** | Asset leg: the tokenised bond (T2BOND) ledger, running the `bondcc` chaincode. |
| **wCBDC Platform** | Cash leg: wholesale CBDC. |
| **Earmark / LockAsset** | Reserve each leg in place before commit. |
| **Debit / SettleLeg** | Settle each leg after the CSE proof is verified. |
| **ReleaseLock / ReleaseEarmark** | Abort path: free both legs if quorum is lost or the lock expires. |

## Status

| Working and demonstrated | Written, needs a Drunix network | Roadmap |
| --- | --- | --- |
| FastrPay DvP demo (simulated and live UMI modes), CSE state machine with abort and release, ed25519 proofs, pricing engine (Kalman, Vasicek, VaR/ES, LTV), collateral loop | Go chaincode `bondcc` (needs `go build` and a Drunix network) | ZK proofs, private data collections, full BFT protocol, marketplace, UPI and foreign-RTGS adapters, real wCBDC |

Bank names in the demo (HDFC Bank, HSBC, Citi Bank, Bank of America) are illustrative participants only. No
affiliation or endorsement is implied.

## Team

FastrPay: Amit (founder) and team.

Please do not circulate or use the flows without prior information. This submission is made to reveal the internal
work of FastrPay (a stealth startup) as a programmable payment platform, and it should be treated confidentially or
with relevant permissions.

Thanks,
Amit
FastrPay Team
