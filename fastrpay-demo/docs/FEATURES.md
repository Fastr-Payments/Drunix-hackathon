# FastrPay Tokenized Bond DvP Demo: Feature Overview

This document walks through everything in the demo, screen by screen, with screenshots of the real app.

- Presenting it live: [PRESENTER_GUIDE.md](PRESENTER_GUIDE.md)
- Connecting it to the UMI sandbox, running and deploying: [UMI_INTEGRATION.md](UMI_INTEGRATION.md)

> The demo uses dummy numbers. By default every UMI call is answered locally (**Simulated**); switch to **Live UMI**
> to send the same requests to the UMI sandbox. HDFC Bank, HSBC, Citi Bank and Bank of America appear only as
> illustrative participants. No affiliation or endorsement is implied.

---

## Contents

1. [The demo at a glance](#1-the-demo-at-a-glance)
2. [Naming: aligned with the FastrPay workflow diagrams](#2-naming-aligned-with-the-fastrpay-workflow-diagrams)
3. [How the pieces fit together](#3-how-the-pieces-fit-together)
4. [Tab 1: Trade Flow](#4-tab-1-trade-flow)
5. [Tab 2: Bond Pricing](#5-tab-2-bond-pricing)
6. [Tab 3: Engine Terminal](#6-tab-3-engine-terminal)
7. [Numbers reference: recording vs demo](#7-numbers-reference-recording-vs-demo)
8. [What is real and what is simulated](#8-what-is-real-and-what-is-simulated)
9. [Code map](#9-code-map)

---

## 1. The demo at a glance

![Trade Flow after a completed Sell](images/05-sell-complete.png)

| Tab | URL | What it demonstrates |
| --- | --- | --- |
| **Trade Flow** | `/#flow` | A T2BOND token and its wCBDC payment moving through the six **UMI** API calls for **Sell, Buy, Swap and Bid**, coordinated by the **FastrPay CSE / DCE** and settled atomically on **Drunix** (asset leg) and the **wCBDC Platform** (cash leg). Simulated or **live against the UMI sandbox**. |
| **Bond Pricing** | `/#pricing` | Where the bond's price comes from: Kalman filter → Vasicek model → discounted cashflows → risk-based LTV → on-chain integers → collateral loop. |
| **Engine Terminal** | `/#terminal` | The engine's command-line run (`py examples/basic_example.py`), replayed and rebuilt from the live pricing numbers. |

The header shows the UMI mode (**UMI · simulated** or **UMI · live**) and the two settlement domains
(**Drunix · wCBDC**).

---

## 2. Naming: aligned with the FastrPay workflow diagrams

The demo uses the terms from the five workflow diagrams in the repository (`FastrPay-CoordinationEngine_*.png`)
and the UMI Playground's own conventions.

| Diagram term | Where it appears in the demo | Previously |
| --- | --- | --- |
| **Marketplace / UMI** | Animation node "UMI · Marketplace"; log prefix `[umi]`; steps 1, 5, 6 | "FSP · Gateway" |
| **FastrPay CSE / DCE** | Step 4 actor; animation node "CSE"; log prefix `[cse]` | "FastrPay CSE" / "Settlement engine" |
| **Intent & Constraint Engine** | Step 1 (signed intents received), step 3 (`validate()`) | n/a |
| **BFT Batch Consensus · permissioned DCE nodes** | Step 4 panel "FastrPay CSE / DCE · BFT batch consensus", chips `DCE-HDFC` … `DCE-BofA`; log prefix `[dce]` | "BFT validators" |
| **Proof Service** | "commit decision + proof (threshold signature 3/4)" | n/a |
| **Adapter Hub** | "Adapter Hub → UMI ReqSettle … (STT3)" | n/a |
| **Drunix** (asset leg) | Animation node "Drunix · Asset ledger"; lane "Drunix · SettleLeg"; log prefix `[drunix]` | "Ledger" |
| **wCBDC Platform** (cash leg) | Lane "wCBDC Platform · Debit · SI13"; log prefix `[wcbdc]` | "wCBDC" |
| `Earmark(batchId, amount)` → `Earmark ACK` | Step 4 log | `earmark(...)` |
| `LockAsset(batchId, expiry)` → `Commit event: LOCKED` | Step 4 log; trade-ticket legs "→ LockAsset →" | `lock_asset(...)`, "escrow" |
| `Commit decision + proof` | Step 4 log | n/a |
| `Debit(batchId, proof)` → `Debit receipt` | Step 4 log | `debit(...)` |
| `SettleLeg(proof) → verify, transfer` → `Commit event: TRANSFERRED` | Step 4 log | `settle_leg(...)` |
| `SETTLED + proof ref` → trade / delivery confirmation | Step 4 and step 6 logs | n/a |
| `ReleaseLock` + `ReleaseEarmark` → batch ABORTED | New **Lock expires** scenario | not shown before |
| Batch states INTENT_RECEIVED → … → SETTLED, REJECTED, ABORTING → RELEASED | Audit lines in the log | SETTLED and REJECTED paths only |
| Buyer · Bank / Investor, Seller · Issuer / Institution | Roles, e.g. "Maker · Seller", "Seller · Issuer", "Counterparty · Buyer" | "Maker", "Counterparty" |
| UMI IDs: `T2BOND-{ORG}-{YEAR}-{SEQ}`, `TXN-{ACTION}-…`, `SETTLE-T2BOND-…` | Ticket, requests, logs | `BOND-1`, `TXN-HDFC-SELL-…` |

The **Engine Terminal** tab keeps the Python engine's own spelling (`lock_asset`, `settle_leg`, `BOND-1`), because it
reproduces that program's output.

---

## 3. How the pieces fit together

```mermaid
flowchart LR
    subgraph P["1 · Participants"]
        B["Buyer<br/>Bank / Investor"]
        S["Seller<br/>Issuer / Institution"]
    end
    subgraph M["2 · Marketplace / UMI"]
        U["ReqTransact · ReqIssue · ReqQuery<br/>ReqSettle · ReqManage"]
    end
    subgraph C["3 · FastrPay CSE / DCE"]
        I["Intent & Constraint Engine"] --> BFT["BFT batch consensus<br/>DCE nodes (3 of 4)"]
        BFT --> PS["Proof Service"] --> AH["Adapter Hub"]
    end
    subgraph D["4 · Settlement domains"]
        DX["Drunix<br/>asset leg · T2BOND"]
        WC["wCBDC Platform<br/>cash leg"]
    end
    Q["Bond Pricing<br/>Vasicek fair value · LTV"]
    B & S --> U --> I
    AH -- "LockAsset · SettleLeg" --> DX
    AH -- "Earmark · Debit" --> WC
    Q -- "price · priceE6 · ltvBps" --> U
```

The batch lifecycle inside the CSE (from `engine.py` and the state-machine diagram):

```mermaid
stateDiagram-v2
    [*] --> INTENT_RECEIVED: ReqTransact (signed intents)
    INTENT_RECEIVED --> VALIDATED: validate()
    VALIDATED --> REJECTED: constraint / KYC fail, no BFT quorum
    VALIDATED --> BATCHED: BFT agree (3 of 4 DCE)
    BATCHED --> LEGS_RESERVED: Earmark ACK + Commit event LOCKED
    BATCHED --> ABORTING: lock / earmark fail
    LEGS_RESERVED --> COMMIT_DECIDED: proof ready
    LEGS_RESERVED --> ABORTING: expiry reached
    COMMIT_DECIDED --> SETTLED: Debit receipt + TRANSFERRED
    ABORTING --> RELEASED: ReleaseLock + ReleaseEarmark ACK
    SETTLED --> [*]
    REJECTED --> [*]
    RELEASED --> [*]
```

---

## 4. Tab 1: Trade Flow

### 4.1 Transaction setup

| Control | Options | Effect |
| --- | --- | --- |
| **Transaction type** | Sell · Buy · Swap · Bid | Who delivers, who pays, the offer type and the number of legs |
| **Maker · org1** | HDFC Bank, HSBC, Citi Bank, Bank of America | Creates the transaction; its UMI calls go to `org1` |
| **Counterparty · org2** | Any other bank ("Best bidder" for Bid) | Queries and confirms; its UMI calls go to `org2` |
| **Units (face 100)** | 1–4,000 | Quantity of T2BOND |
| **CSE scenario** | Settles · Quorum lost · Lock expires | Which path the CSE batch takes at step 4 (see [4.8](#48-cse-scenarios-settles-quorum-lost-lock-expires)) |

| Type | Offer | T2BOND goes | wCBDC goes | Price |
| --- | --- | --- | --- | --- |
| **Sell** | `SELL_OFFER` | Maker → Counterparty | Counterparty → Maker | Vasicek fair value |
| **Buy** | `BUY_ORDER` | Counterparty → Maker | Maker → Counterparty | Vasicek fair value |
| **Swap** | `SWAP` | T2BOND 8% 2Y Maker → Cpty, T2BOND 7.25% 3Y Cpty → Maker | Value gap only | Both at Vasicek fair value |
| **Bid** | `BID` | Maker → best bidder | Best bidder → Maker | Winning bid |

The **Trade ticket** lists each leg (`ASSET LEG · DRUNIX · SILT`, `CASH LEG · wCBDC · SI13`), the asset ID, the
unit price and the transaction ID. Its badge reads DRAFT → IN PROGRESS → SETTLED, or REJECTED / ABORTED / API ERROR.

### 4.2 UMI connection

| Control | What it does |
| --- | --- |
| **Simulated / Live UMI** | Simulated builds the real requests but answers them locally. Live sends them to the UMI sandbox through `/api/umi` |
| Base URL | Where the relay points (`UMI_BASE_URL`) |
| **Test connection** | Checks reachability; runs automatically when you pick Live UMI |
| **Fallback** checkbox | If a live call fails, continue with the simulated result (default on), or stop the flow |

![UMI connection](images/23-umi-connection.png)

### 4.3 The six steps

**Run step N** runs one step; **Run full flow** runs all; **Reset** starts a fresh trade with new IDs. Click any circle
to inspect that step.

| # | UMI call | Actor | What happens | UMI status | CSE state |
| --- | --- | --- | --- | --- | --- |
| 1 | `ReqTransact` | Maker · org1 | Offer created; maker-checker publishes it; signed intents reach the CSE's Intent & Constraint Engine | `MAKER_SUBMITTED → CHECKER_APPROVED → PUBLISHED` | `INTENT_RECEIVED` |
| 2 | `ReqIssue` | Seller · Issuer | T2BOND minted on Drunix; oracle writes `priceE6` and `ltvBps` | `ACTIVE` | |
| 3 | `ReqQuery` ×2 | Counterparty · org2 | Asset and offer read from Drunix; `validate()`: signatures, KYC, constraints, funds | `ACTIVE`, `PUBLISHED` | `VALIDATED` |
| 4 | `ReqSettle` | FastrPay CSE / DCE | BFT batch → Earmark + LockAsset → commit + proof → Debit + SettleLeg (STT3) | `INITIATED → IN_PROGRESS → SETTLED` | `BATCHED → LEGS_RESERVED → COMMIT_DECIDED → SETTLED` |
| 5 | `ReqManage` | Maker · org1 | Transaction closed with settlement ID + proof ref | `SETTLED` | |
| 6 | `ReqQueryTxn` | Counterparty · org2 | Final state verified; audit chain + reconciliation; confirmations | `SETTLED` | audit verified |

```mermaid
sequenceDiagram
    autonumber
    participant B as Buyer
    participant U as Marketplace / UMI
    participant C as FastrPay CSE / DCE
    participant D as Drunix
    participant W as wCBDC Platform
    participant S as Seller
    B->>U: Select asset + checkout (ReqTransact)
    U->>U: KYC / risk approval
    U->>C: Buyer + seller signed intents
    C->>C: Validate, BFT batch, commitment
    C->>W: Earmark(batchId, amount)
    W-->>C: Earmark ACK
    C->>D: LockAsset(batchId, expiry)
    D-->>C: Commit event: LOCKED
    C->>C: Commit decision + proof
    C->>W: Debit(batchId, proof)
    C->>D: SettleLeg(proof) → verify, transfer
    W-->>C: Debit receipt
    D-->>C: Commit event: TRANSFERRED
    C-->>U: SETTLED + proof ref (ReqSettle / ReqManage)
    U-->>B: Trade confirmation
    U-->>S: Delivery confirmation
```

### 4.4 Live animation

Steps 1, 2 and 5 show a forward flow (bank → **UMI** → **CSE** or **Drunix** → offer, token or record). Steps 3 and 6 show a
read-only query round trip to Drunix.

![Step 1 in flight](images/02-step1-in-flight.png)

Step 4 shows the atomic DvP: the lanes **Drunix · SettleLeg · T2BOND** and **wCBDC Platform · Debit · SI13**, with the
**FastrPay CSE / DCE · BFT batch consensus** panel where the DCE nodes sign first. Then both legs move together.

![DvP in flight](images/03-dvp-in-flight.png)
![DvP settled](images/04-dvp-settled.png)

### 4.5 Step detail, UMI request and UMI response

- **Step detail:** actor and role, explanation, inputs and outputs, UMI status chips.
- **UMI request:** the full URL (`POST …/org1/ReqTransact/TXN-OFFER-HDFC-…?action=CREATE&type=T2BOND`), headers and
  JSON body, with **Copy as cURL**. Tabs appear when a step sends more than one call (step 2 for Swap, step 3).
- **UMI response:** the reply, with a badge `SIMULATED · 200`, `LIVE · 200 · 1178 ms` or `LIVE · NO RESPONSE`, and
  `fallback: simulated result used` when relevant.

![Step detail and UMI request](images/07-step-detail-and-request.png)
![UMI response, live](images/25-umi-response.png)
![UMI response for ReqSettle](images/26-umi-response-settle.png)

### 4.6 Log and wallet balances

- **UMI · CSE · Drunix · wCBDC log:** one line per UMI call (`[umi→org1] POST /ReqTransact/… → 200 SUCCESS (1119 ms)`),
  then the steps in diagram terms: `[cse]`, `[dce]`, `[cse→wcbdc] Earmark`, `[cse→drunix] LockAsset`,
  `[drunix] Commit event: LOCKED`, `Debit`, `SettleLeg`, `Commit event: TRANSFERRED`, and audit lines with hashes.
- **Wallet balances:** wCBDC and T2BOND per bank (each starts with ₹500,000). Nothing moves until the CSE commits
  at step 4.

![Log and balances](images/06-log-and-balances.png)

### 4.7 Swap and Bid

**Swap:** HDFC delivers T2BOND 8% 2Y (98.316), HSBC delivers T2BOND 7.25% 3Y (96.526), and the ₹1,790 gap settles in
wCBDC. All three legs move in one atomic step, and step 2 issues two assets (one on org1, one on org2).

![Swap ticket](images/08-swap-ticket.png)
![Swap settled](images/09-swap-settled.png)

**Bid:** the maker auctions; the other banks bid; Citi wins at 98.255 (HSBC 98.132, BofA 98.073). The ReqTransact
payload carries `counterparty: "OPEN_AUCTION"`, the reserve price, all bids and the winner.

![Bid book](images/12-bid-book.png)
![Bid request](images/13-bid-request.png)

### 4.8 CSE scenarios: Settles, Quorum lost, Lock expires

| Scenario | DCE signatures | CSE path | UMI calls sent | Balances |
| --- | --- | --- | --- | --- |
| **Settles** (default) | 3/4 (one silent) | … → COMMIT_DECIDED → SETTLED | all six steps | Both legs move |
| **Quorum lost** | 2/4 | VALIDATED → **REJECTED** | steps 1–3 only | Unchanged |
| **Lock expires** | 3/4 | BATCHED → LEGS_RESERVED → **ABORTING → RELEASED** (`ReleaseLock` + `ReleaseEarmark`) | steps 1–3 only | Unchanged |

![Quorum lost](images/10-bft-rejected.png)
![Log after rejection](images/11-bft-rejected-log.png)
![Lock expired](images/27-lock-expired.png)
![Log after lock expiry](images/28-lock-expired-log.png)

---

## 5. Tab 2: Bond Pricing

![Bond Pricing](images/14-pricing-overview.png)

| Card | What it shows |
| --- | --- |
| **1 · Kalman filter** | Quotes 7.10 / 7.14 / 7.12% → r0 **7.1199%**; the gain k falls 0.498 → 0.333 |
| **2 · Vasicek** | `dr = a(b − r)dt + σ dW`; sliders for a, b, σ; fan chart with hover; one-step mean 7.1085%, sd 0.5712%; P(0,2y) **0.86802**; 100k-path Monte Carlo 0.86795 |
| **3 · Bond price** | 8.0 × 0.91762 + 108.0 × 0.84237 = **98.316** → ₹98,316 for 1,000 units; swap bond 96.526 |
| **4 · Risk → LTV → oracle** | `1 − (10% + 4 × 1.14%) = 85.0%`; `update_risk(INE-DEMO-001, 8500, 98316444)` |
| **5 · Collateral loop** | Limit ₹83,569; borrow ₹41,784 split Venue_C 30,000 + Venue_A 11,784; rate 9.00% |

![Kalman](images/15-kalman.png)
![Vasicek](images/16-vasicek.png)
![Bond price](images/17-bond-price.png)
![Risk and LTV](images/18-risk-ltv.png)
![Collateral](images/19-collateral.png)

The Vasicek price feeds the trade (unit price, notional) and the ReqIssue payload (`priceE6`, `ltvBps`).

---

## 6. Tab 3: Engine Terminal

A replay of `py examples/basic_example.py` (Replay, Show all, Copy), rebuilt from the live pricing numbers. With the
default inputs it matches the recorded run.

![Terminal](images/20-terminal-replay.png)
![Terminal, top](images/21-terminal-top.png)
![Terminal, bottom](images/22-terminal-bottom.png)

---

## 7. Numbers reference: recording vs demo

`npm run check:quant` re-verifies these.

| Quantity | Terminal recording | Demo (defaults) |
| --- | --- | --- |
| r0 | 7.1199% | 7.1199% |
| One-step mean / sd | 7.1085% / 0.5712% | same |
| P(0,2y) | 0.86802 | 0.86802 |
| Monte Carlo 100k | 0.86804 | 0.86795 (different seed) |
| Bond price | 98.316 → INR 98,316 | same |
| LTV / ltvBps / priceE6 | 85.0% / 8500 / 98316444 | same |
| Buyer cash after DvP | 401,684 | 401,684 |
| Borrow / router split / rate | 41,784 / {Venue_C: 30000, Venue_A: 11784} / 9.00% | same |

---

## 8. What is real and what is simulated

| Real | Simulated |
| --- | --- |
| Kalman, Vasicek (closed form + Monte Carlo), bond pricing, LTV, collateral, routing | The CSE / DCE itself: BFT signatures and hashes are display-only |
| **In Live UMI mode:** the HTTP calls to the UMI sandbox and their responses | **In Simulated mode:** UMI responses (same envelope as the sandbox) |
| The UMI request formats (see [UMI_INTEGRATION.md](UMI_INTEGRATION.md) for confirmed vs inferred fields) | Bid prices are fixed offsets from fair value; VaR/ES are inputs |
| The BFT quorum rule and its effect on what gets sent | wCBDC balances (the UMI sandbox has no cash ledger in these calls) |

---

## 9. Code map

```
fastrpay-demo/
├─ api/umi.js                  Vercel function: POST /api/umi relay, GET ?op=health|config
├─ server/umi-proxy.js         Relay logic (allow-list, validation, timeout), shared by Vercel, Vite and CLI
├─ src/umi/requests.js         Every UMI request body + simulated responses (confirmed vs inferred noted inline)
├─ src/umi/client.js           Browser client for /api/umi
├─ src/lib/flow.js             Trade builder (Sell/Buy/Swap/Bid), CSE scenarios, steps, logs, balances
├─ src/lib/quant.js            Kalman, Vasicek, bond pricing, LTV, collateral, router
├─ src/lib/terminal.js         Rebuilds the basic_example.py output
├─ src/components/             TradeFlow (incl. UMI connection/request/response), LiveAnimation, BondPricing, RateChart, TerminalReplay
├─ scripts/mock-umi.mjs        Local UMI stand-in (npm run mock:umi)
├─ scripts/check-umi.mjs       Sends the six calls from the CLI (npm run check:umi)
├─ scripts/check-quant.mjs     Pricing regression vs the recorded run
├─ vite.config.js              Also serves /api/umi in dev and preview
├─ vercel.json                 Vite build + function maxDuration
└─ .env.example / .env.mock    Relay configuration
```
