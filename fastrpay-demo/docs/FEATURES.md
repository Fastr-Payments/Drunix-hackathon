# FastrPay Tokenized Bond DvP Demo: Feature Overview

This document walks through everything in the demo, screen by screen, with screenshots of the real app.
For a click-by-click presentation script, see [PRESENTER_GUIDE.md](PRESENTER_GUIDE.md).

> **Everything is simulated.** The app runs entirely in the browser, with dummy numbers and no backend, wallet,
> keys or network calls. HDFC Bank, HSBC, Citi Bank and Bank of America appear only as illustrative participants.
> No affiliation or endorsement is implied.

---

## Contents

1. [The demo at a glance](#1-the-demo-at-a-glance)
2. [How the pieces fit together](#2-how-the-pieces-fit-together)
3. [Tab 1: Trade Flow](#3-tab-1-trade-flow)
   - [Transaction setup](#31-transaction-setup)
   - [The six-step lifecycle](#32-the-six-step-lifecycle)
   - [Live animation](#33-live-animation)
   - [Step detail and request preview](#34-step-detail-and-request-preview)
   - [Ledger log and wallet balances](#35-ledger--engine-log-and-wallet-balances)
   - [Sell and Buy](#36-sell-and-buy)
   - [Swap](#37-swap)
   - [Bid](#38-bid)
   - [BFT validators and atomic failure](#39-bft-validators-and-atomic-failure)
4. [Tab 2: Bond Pricing](#4-tab-2-bond-pricing)
5. [Tab 3: Engine Terminal](#5-tab-3-engine-terminal)
6. [Numbers reference: recording vs demo](#6-numbers-reference-recording-vs-demo)
7. [What is real and what is simulated](#7-what-is-real-and-what-is-simulated)
8. [Code map](#8-code-map)

---

## 1. The demo at a glance

![Trade Flow tab, initial state](images/01-trade-flow-overview.png)

The demo has three tabs, switched from the header. Each tab has its own URL hash, so you can deep-link to it.

| Tab | URL | What it demonstrates |
| --- | --- | --- |
| **Trade Flow** | `/#flow` | A tokenized bond and its wCBDC payment moving through six API calls, for **Sell, Buy, Swap and Bid**, between four demo banks. Settlement is atomic, with a BFT validator quorum. |
| **Bond Pricing** | `/#pricing` | Where the bond's price comes from: Kalman filter → Vasicek short-rate model → discounted cashflows → risk-based LTV → on-chain integers → collateralised borrowing. |
| **Engine Terminal** | `/#terminal` | The engine's command-line run (`py examples/basic_example.py`), replayed line by line and rebuilt from the live pricing numbers. |

Header badges: **SANDBOX** (simulated environment), **Drunix ledger** (tokenized asset ledger) and **wCBDC · INR**
(wholesale CBDC cash leg).

---

## 2. How the pieces fit together

The three tabs share one pricing state. If you change an input on **Bond Pricing**, the trade amounts on **Trade Flow**
and every line on **Engine Terminal** update with it.

```mermaid
flowchart LR
    subgraph P["Bond Pricing"]
        K["Kalman filter<br/>r0 = 7.1199%"] --> V["Vasicek model<br/>P(0,2y) = 0.86802"]
        V --> B["Bond price<br/>98.316 per 100"]
        B --> R["ES → LTV<br/>85.0% · 8500 bps"]
        R --> C["Collateral loop<br/>borrow ₹41,784"]
    end
    B -- "fair value / unit price" --> T["Trade Flow<br/>Sell · Buy · Swap · Bid"]
    R -- "priceE6 · ltvBps<br/>(oracle write)" --> T
    P -- "all numbers" --> E["Engine Terminal<br/>basic_example.py replay"]
```

The settlement engine (FastrPay CSE) follows the state machine from `engine.py`:

```mermaid
stateDiagram-v2
    [*] --> INTENT_RECEIVED: ReqTransact
    INTENT_RECEIVED --> VALIDATED: ReqQuery (sigs, KYC, terms, funds)
    INTENT_RECEIVED --> REJECTED
    VALIDATED --> BATCHED: ≥3 of 4 validator signatures
    VALIDATED --> REJECTED: no BFT quorum
    BATCHED --> LEGS_RESERVED: lock bond + earmark wCBDC
    BATCHED --> ABORTING
    LEGS_RESERVED --> COMMIT_DECIDED: point of no return
    LEGS_RESERVED --> ABORTING: expiry / lock failure
    COMMIT_DECIDED --> SETTLED: debit + settle_leg (both legs)
    ABORTING --> RELEASED: release lock + earmark
    SETTLED --> [*]
    REJECTED --> [*]
    RELEASED --> [*]
```

---

## 3. Tab 1: Trade Flow

### 3.1 Transaction setup

The **Transaction setup** card (top left) defines the trade:

| Control | Options | Effect |
| --- | --- | --- |
| **Transaction type** | Sell · Buy · Swap · Bid | Changes who delivers, who pays, the offer type and the number of legs. |
| **Maker** | HDFC Bank, HSBC, Citi Bank, Bank of America | The bank that creates the transaction (step 1). |
| **Counterparty** | Any bank other than the maker | Replaced by **"Best bidder"** for Bid. Picking the counterparty's bank as maker swaps the two. |
| **Units (face 100)** | 1 – 4,000 | Quantity of `BOND-1`. Notional = units × unit price. |
| **Faulty validators** | 0 · 1 · 2 | How many of the 4 bank validators stay silent. With **2**, the trade is rejected at step 4. |

The **Trade ticket** card below it lists every leg (delivery and payment), the unit price, the transaction ID, and a link
to the Vasicek fair value. Its badge moves from **DRAFT** to **IN PROGRESS** to **SETTLED** (or **FAILED**).

| Type | Offer on-chain | Bond goes | wCBDC goes | Price |
| --- | --- | --- | --- | --- |
| **Sell** | `SELL_OFFER` | Maker → Counterparty | Counterparty → Maker | Vasicek fair value |
| **Buy** | `BUY_ORDER` | Counterparty → Maker | Maker → Counterparty | Vasicek fair value |
| **Swap** | `SWAP` | `BOND-1` Maker → Cpty, `BOND-2` Cpty → Maker | Value gap only, from whoever receives more | Both bonds at Vasicek fair value |
| **Bid** | `BID` | Maker → best bidder | Best bidder → Maker | The winning bid |

### 3.2 The six-step lifecycle

The stepper follows the six UMI API calls. **Run step N** runs one step; **Run full flow** runs all six back to back;
**Reset** starts a fresh trade with new IDs. Click any circle to inspect that step without running it.

| # | API call | Actor | What happens | Status shown | Engine state |
| --- | --- | --- | --- | --- | --- |
| 1 | `ReqTransact` | Maker | Records the offer with price, quantity, counterparty, 1-hour expiry; maker-checker approval. Signed intents enter the CSE. | `MAKER_SUBMITTED → CHECKER_APPROVED → PUBLISHED` | `INTENT_RECEIVED` |
| 2 | `ReqIssue` | Issuer (seller) | Mints 1,000 `BOND-1` (`INE-DEMO-001`) into the seller's wallet; the oracle writes `priceE6` and `ltvBps`. | `ACTIVE` | |
| 3 | `ReqQuery` | Counterparty | Read-only query of asset + offer; the CSE checks signatures, KYC, matching terms and funds. | `ACTIVE`, `PUBLISHED` | `VALIDATED` |
| 4 | `ReqSettle` | FastrPay CSE | BFT signatures → lock bond + earmark cash → commit → debit + transfer, atomically (STT3 = SILT + SI13). | `INITIATED → IN_PROGRESS → SETTLED` | `BATCHED → LEGS_RESERVED → COMMIT_DECIDED → SETTLED` |
| 5 | `ReqManage` | Maker | Closes the transaction as SETTLED with the settlement reference and new owner. | `SETTLED` | |
| 6 | `ReqQueryTxn` | Counterparty | Verifies the final state; the engine replays the audit hash chain and reconciles. | `SETTLED` | audit verified |

```mermaid
sequenceDiagram
    autonumber
    participant M as Maker (e.g. HDFC)
    participant F as FSP Gateway
    participant L as Drunix Ledger
    participant E as FastrPay CSE
    participant W as wCBDC Platform
    participant C as Counterparty (e.g. HSBC)

    M->>F: ReqTransact (SELL_OFFER, signed intent)
    F->>L: publish offer
    L-->>M: PUBLISHED · block #1042
    M->>L: ReqIssue: mint BOND-1, update_risk(priceE6, ltvBps)
    C->>F: ReqQuery (asset + offer)
    F->>L: read state
    L-->>C: ACTIVE · PUBLISHED
    C->>E: intents validated
    E->>E: BFT: 3 of 4 validators sign the commitment
    E->>L: lock_asset(batchId, BOND-1)
    E->>W: earmark(batchId, amount)
    E->>W: debit (SI13 payment leg)
    E->>L: settle_leg (SILT token leg)
    L-->>E: TRANSFERRED · SETTLED
    M->>L: ReqManage: status SETTLED
    C->>L: ReqQueryTxn
    L-->>C: SETTLED · audit chain verifies
```

### 3.3 Live animation

Each step has its own animation, and the block number goes up from `#1042` for step 1 to `#1047` for step 6.

**Steps 1, 2 and 5: forward flow.** A packet travels from the acting bank through the FSP gateway to the ledger
and on to the offer, token or transaction record.

![Step 1 in flight](images/02-step1-in-flight.png)

**Steps 3 and 6: query round trip.** The packet goes out to the read-only ledger and comes back with the response.

**Step 4: atomic DvP settlement.** Two lanes run between seller and buyer: `BOND-1 · SILT` (token leg) and
`wCBDC · SI13` (payment leg). The four bank validators sign first, and then **both legs move at the same moment**.

![DvP settlement in flight](images/03-dvp-in-flight.png)

![DvP settled](images/04-dvp-settled.png)

### 3.4 Step detail and request preview

Below the animation:

- **Step detail** shows the actor and role, a plain-English explanation, inputs and outputs (ticked once the step
  completes), and status chips coloured by the UMI status scheme.
- **Request preview** shows the exact JSON payload for that call (`POST /ReqSettle/{settlement-id}` and so on), with
  syntax highlighting and a **Copy** button. Step 4 contains the SILT + SI13 instructions and the BFT proof.

![Step detail and request preview](images/07-step-detail-and-request.png)

### 3.5 Ledger & engine log and wallet balances

- **Ledger & engine log** is a terminal-style feed that fills in step by step with the same kind of calls the
  Python engine prints: `[chain] mint(...)`, `[chain] lock_asset(...)`, `[wcbdc] earmark(...)`, `[bft] signers [...]`,
  `audit: A → B hash ...`, and the final `audit chain verifies: True reconciliation: {...}`.
- **Wallet balances** show every bank's wCBDC and bond holdings (each starts with ₹500,000). Banks outside the trade
  are dimmed. Bonds appear after step 2, and **nothing moves until step 4**, when both legs settle together and the
  changes are highlighted.

![Ledger log and wallet balances after a Sell](images/06-log-and-balances.png)

A completed Sell (HDFC sells 1,000 BOND-1 to HSBC at 98.316):

![Completed Sell](images/05-sell-complete.png)

### 3.6 Sell and Buy

- **Sell:** the maker is the seller and issuer. With the defaults (HDFC → HSBC), HSBC ends with 1,000 `BOND-1` and
  **₹401,684**, which matches the buyer's balance in the terminal recording.
- **Buy:** the mirror image. The maker posts a `BUY_ORDER`, the counterparty mints and delivers the bond, and the
  maker pays.

### 3.7 Swap

A bond-for-bond exchange. The maker delivers `BOND-1` (8.00% 2Y, fair value **98.316**), and the counterparty delivers
`BOND-2` (`INE-DEMO-002`, 7.25% 3Y, fair value **96.526**). Both prices come from the same Vasicek curve. The value
gap of **₹1,790** settles as a third wCBDC leg, and all three legs move in one atomic step.

![Swap trade ticket with three legs](images/08-swap-ticket.png)

![Swap settled: three lanes](images/09-swap-settled.png)

### 3.8 Bid

The maker auctions its bond. The other three banks submit signed bids around the fair value, and the best bid wins
and goes to settlement. The **Bid book** card shows every bid, its distance from fair value, and the **WINNER**.
With HDFC as maker, Citi wins at **98.255**, against HSBC at 98.132 and Bank of America at 98.073.

![Bid book and ticket](images/12-bid-book.png)

The `ReqTransact` payload for a Bid lists the auction (`counterparty: "OPEN_AUCTION"`, reserve price, all bids):

![Bid request payload](images/13-bid-request.png)

### 3.9 BFT validators and atomic failure

All four banks run a validator node (n = 4, f = 1, quorum 2f + 1 = **3**). Silent nodes are picked from banks outside
the trade first.

| Faulty validators | Signatures | Outcome |
| --- | --- | --- |
| 0 | 4 / 4 | Settles |
| 1 (default) | 3 / 4 | Settles; one validator shows **silent**, matching "DCE-D is faulty and stays silent" in the recording |
| 2 | 2 / 4 | **Rejected at step 4.** No quorum, nothing locked or debited, balances unchanged, steps 5–6 locked |

![BFT rejection](images/10-bft-rejected.png)

![Log after a rejection](images/11-bft-rejected-log.png)

---

## 4. Tab 2: Bond Pricing

![Bond Pricing overview](images/14-pricing-overview.png)

The **pipeline strip** at the top summarises the six stages and their current outputs. **Reset to recorded run**
restores the defaults that reproduce the terminal recording.

### 4.1 Kalman filter: clean starting rate

Three noisy yield quotes (7.10%, 7.14%, 7.12%) are filtered into one starting short rate **r0 = 7.1199%**. The table
shows the Kalman gain `k = P/(P+R)` falling (0.498 → 0.333) as the filter becomes more certain. All three quotes
can be edited.

![Kalman filter](images/15-kalman.png)

### 4.2 Vasicek short-rate model

`dr = a(b − r)dt + σ dW`, with sliders for **a** (pull speed, default 0.4), **b** (long-run rate, 7%) and **σ**
(volatility, 0.012).

- **Fan chart:** 28 simulated rate paths over 2 years, the expected rate `E[r(t)]`, a ±2σ band, and the long-run
  level b. Hover over it for a crosshair tooltip.
- **One step of 0.25y:** mean **7.1085%** (drifts toward b), standard deviation **0.5712%**, Z = ±1 shocks
  6.54%–7.68%.
- **Closed-form zero-coupon price** `P(0,2y)` = **0.86802**.
- **Monte Carlo check:** 100,000 simulated paths of `E[exp(−∫r dt)]` = **0.86795**. The tiny difference from the
  closed form is sampling noise (the recording's run printed 0.86804).

![Vasicek model](images/16-vasicek.png)

### 4.3 Bond price

Each annual cashflow is discounted with the Vasicek zero-coupon price multiplied by the credit spread factor
`e^(−s·t)`, where s = 150 bp.

| Year | Cashflow | × discount | PV |
| --- | --- | --- | --- |
| 1 | 8.0 | 0.91762 | 7.341 |
| 2 | 108.0 | 0.84237 | 90.975 |
| | | **Price** | **98.316** → 1,000 units = **₹98,316** |

Coupon, years (1–10), spread and units can all be edited. The card also shows the swap leg `BOND-2` priced on
the same curve.

![Bond price](images/17-bond-price.png)

### 4.4 Risk → dynamic LTV → chain oracle

`LTV = 1 − (haircut + k × ES99)`, floored to 50 bp so the chaincode stores an integer:
`1 − (10% + 4 × 1.14%) = 85.44% → 85.0%`. The oracle then writes `update_risk(INE-DEMO-001, 8500, 98316444)`,
using `priceE6` and `ltvBps` because the chaincode has no floats.

VaR99 (0.51%) and ES99 (1.14%) are **inputs** taken from the engine's `risk_metrics()` output in the recording, and
you can edit them to show LTV responding.

![Risk and LTV](images/18-risk-ltv.png)

### 4.5 Collateral loop

The bond is pledged and the LTV sets a credit limit (₹83,569). The **Borrow share** slider draws a fraction of it
(default 50% → **₹41,784**). The risk-aware smart order router fills the cheapest venue first:
**Venue_C 30,000 + Venue_A 11,784**. The borrow rate follows `5% + 8% × utilisation` = **9.00%** at 50%.
Lifecycle: lock_collateral → borrow → release refused (debt) → repay → release_collateral.

![Collateral loop](images/19-collateral.png)

---

## 5. Tab 3: Engine Terminal

A replay of the engine's command-line run, typed out line by line, with **Replay**, **Show all** and **Copy**
buttons. Each line is generated from the live pricing state, so it reproduces the recording with the default inputs
and changes when you change inputs on the Bond Pricing tab.

It covers the seven stages of the recording: STEP 0 setup (KYC, listing, mint, 4 DCE nodes) → STEP 1 Kalman →
STEP 2 Vasicek → STEP 3 bond price → STEP 4 risk/LTV/oracle → STEP 5 atomic DvP with BFT and audit hashes →
STEP 6 collateral loop → **DONE**.

![Terminal replay](images/20-terminal-replay.png)

![Terminal, first steps](images/21-terminal-top.png)

![Terminal, DvP and collateral steps](images/22-terminal-bottom.png)

---

## 6. Numbers reference: recording vs demo

Run `npm run check:quant` to re-verify these automatically.

| Quantity | Terminal recording | Demo (defaults) |
| --- | --- | --- |
| Filtered quotes | 7.1000 / 7.1199 / 7.1199% | 7.1000 / 7.1199 / 7.1199% |
| r0 | 7.1199% | 7.1199% |
| One-step mean / sd (0.25y) | 7.1085% / 0.5712% | 7.1085% / 0.5712% |
| Shocks Z = −1 / 0 / +1 | 6.5373 / 7.1085 / 7.6797% | same |
| P(0,2y) closed form | 0.86802 | 0.86802 |
| Monte Carlo 100k | 0.86804 | 0.86795 (different random seed) |
| Discount factors y1 / y2 | 0.91762 / 0.84237 | same |
| Bond price | 98.316 → INR 98,316 | 98.316 → ₹98,316 |
| VaR99 / ES99 | 0.51% / 1.14% | 0.51% / 1.14% (inputs) |
| LTV / ltvBps / priceE6 | 85.0% / 8500 / 98316444 | same |
| Buyer cash after DvP | 401,684 | 401,684 |
| Borrow / router split | 41,784 / {Venue_C: 30000, Venue_A: 11784} | same |
| Borrow rate at 50% | 9.00% | 9.00% |

---

## 7. What is real and what is simulated

| Real (computed live in the browser) | Simulated (for illustration) |
| --- | --- |
| Kalman filter, Vasicek closed form, 100k-path Monte Carlo, bond pricing, LTV rule, collateral maths, order routing | Ledger, FSP gateway, wCBDC platform and validators: there are no network calls |
| BFT quorum rule (3 of 4) and its effect on settlement | ed25519 signatures and hashes are display-only (a short non-cryptographic hash) |
| Balance changes from each leg | Bid prices are fixed offsets from fair value |
| | VaR99 / ES99 are inputs, not computed |

---

## 8. Code map

```
fastrpay-demo/
├─ src/lib/quant.js          Kalman, Vasicek (closed form + Monte Carlo), bond pricing, LTV, collateral, router
├─ src/lib/flow.js           Sell/Buy/Swap/Bid trade builder, the 6 steps, BFT quorum, balances, request payloads
├─ src/lib/terminal.js       Regenerates the basic_example.py output from live numbers
├─ src/lib/banks.js          Demo participants
├─ src/components/
│  ├─ TradeFlow.jsx          Trade Flow tab (setup, ticket, stepper, detail, request, log, balances)
│  ├─ LiveAnimation.jsx      Per-step animations, incl. the DvP lanes and validators
│  ├─ BondPricing.jsx        Bond Pricing tab
│  ├─ RateChart.jsx          Vasicek fan chart with hover tooltip
│  └─ TerminalReplay.jsx     Engine Terminal tab
├─ scripts/check-quant.mjs   Regression check against the recorded run
└─ docs/                     This file, the presenter guide and screenshots
```
