# FastrPay Demo: Presenter Guide

How to present the demo once it is open in the browser: what to click, what to point at, and what to say.

- Every feature in detail: [FEATURES.md](FEATURES.md)
- Starting the app, live UMI setup and deployment: [UMI_INTEGRATION.md](UMI_INTEGRATION.md)

Each part of the script uses three labels:

- **Click** is what to do.
- **Point at** is where the audience should look.
- **Say** gives the talking points. Paraphrase them; don't read them out.

---

## Before you go live (3 minutes)

| ✔ | Check |
| --- | --- |
| ☐ | Open the deployed URL in **Chrome or Edge**, in a fresh window. Close unrelated tabs. |
| ☐ | Full screen (`F11`). On a 1080p screen set zoom to **80–90%** (`Ctrl` + `−`). |
| ☐ | **Refresh** (`F5`). Nothing is saved, so a refresh always returns to the default state. |
| ☐ | **Decide: Simulated or Live UMI.** In **Trade Flow → UMI connection**, pick **Live UMI**. The connection test runs by itself. |
| | • Pill says **UMI reachable** → present in **Live UMI**. Every step sends its real request to the sandbox. |
| | • Pill says **Not reachable** → switch back to **Simulated**. The demo is identical, except the responses are generated locally. |
| ☐ | Leave **"If a live call fails, keep going…"** ticked. A slow or failed call then can't derail the presentation. |
| ☐ | Do one dry run of **Run full flow**, then refresh again. |
| ☐ | Stay on the browser tab while animations run (browsers pause them in background tabs). |

**Default state after a refresh:** Sell · HDFC Bank (maker, org1) → HSBC (counterparty, org2) · 1,000 units ·
CSE scenario **Settles** · UMI **Simulated** · T2BOND fair value **98.316**.

> **Rehearsing offline?** Run `npm run mock:umi` and `npm run dev:mock` (see UMI_INTEGRATION.md). **Live UMI** then
> talks to a local stand-in that behaves like the sandbox.

---

## Run of show

| Part | Tab | Time | Feature |
| --- | --- | --- | --- |
| 1. Opening | Trade Flow | 0:30 | The architecture in one sentence |
| 2. Sell, step by step | Trade Flow | 3:30 | Six UMI calls, the CSE / DCE batch, atomic DvP on Drunix + wCBDC |
| 3. When things go wrong | Trade Flow | 1:30 | Quorum lost (REJECTED) and Lock expires (ABORTING → RELEASED) |
| 4. Swap and Bid | Trade Flow | 1:30 | Three legs; auction |
| 5. Where the price comes from | Bond Pricing | 2:30 | Kalman → Vasicek → price → LTV → collateral |
| 6. The engine run | Engine Terminal | 1:00 | Same numbers as the CLI |
| 7. Close | any | 0:30 | Summary |

That's about **11 minutes**. For the short version, see [The 3-minute version](#the-3-minute-version).

---

## 1. Opening (0:30)

**Point at:** the page title "DvP lifecycle", then the header pills **UMI · live/simulated**
and **Drunix · wCBDC**.

**Say:**
- "The buyer and seller trade on the **Marketplace / UMI**. **FastrPay's CSE**, the coordination and settlement
  engine running on permissioned **DCE** nodes, coordinates both legs. The bond lives on **Drunix**, and the cash on the
  **wCBDC Platform**."
- If you're in Live UMI mode: "Every step you'll see is a real API call to the UMI sandbox."
- "The four banks are illustrative, and every number is a dummy."

---

## 2. Sell, step by step (3:30)

Use **Run step** so you control the pace.

**Point at (first):** the **Trade ticket**. The asset leg (Drunix · SILT) delivers 1,000 `T2BOND-HDFC-…` from HDFC to
HSBC. The cash leg (wCBDC · SI13) pays ₹98,316 from HSBC to HDFC. Each goes through **LockAsset** or **Earmark** first.

**Say:** "HDFC sells 1,000 units of a tokenized bond to HSBC at its Vasicek fair value of 98.316."

### Step 1 · ReqTransact
**Click:** **Run step 1**.
**Point at:** the packet HDFC → UMI → CSE → Offer. In the **UMI request** card: `POST …/org1/ReqTransact/TXN-OFFER-HDFC-…?action=CREATE&type=T2BOND`,
the `UseCase-Id` header, and `contractName: TransactionContract`, `methodName: Create`. In **UMI response**:
`status: "SUCCESS"`, plus the `LIVE · 200 · … ms` badge when in live mode.
**Say:** "The maker creates the offer on UMI, the way the UMI Playground does it. Maker-checker approval publishes it,
and both banks' signed intents reach the CSE's Intent & Constraint Engine."

### Step 2 · ReqIssue
**Click:** **Run step 2**.
**Point at:** the token arriving in the HDFC wallet. In the request body: `assetType: T2BOND`, `priceE6: 98316444` and
`ltvBps: 8500`. In the log: `oracle update_risk(…, ltvBps=8500, priceE6=98316444)`.
**Say:** "The bond is issued as a T2BOND token on Drunix. The price and loan-to-value go on-chain as integers,
because chaincode never uses floats."

### Step 3 · ReqQuery
**Click:** **Run step 3**.
**Point at:** the round trip HSBC ⇄ UMI ⇄ Drunix, and the two tabs in **UMI request** (asset, then transaction, both
sent as `org2`). In the log: `validate(): signatures ✓ · KYC ✓ · constraints ✓ · funds ✓`.
**Say:** "HSBC independently reads the asset and the offer. The CSE validates both intents before anything is locked."

### Step 4 · ReqSettle (the key moment)
**Click:** **Run step 4**, then pause for about 3 seconds and let it play.

<img src="images/03-dvp-in-flight.png" width="720" alt="Atomic DvP">

**Point at:**
1. **FastrPay CSE / DCE · BFT batch consensus:** DCE-HDFC, DCE-HSBC and DCE-Citi **signed**, DCE-BofA **silent**
   ("3/4 DCE signatures · quorum 3").
2. The two lanes, **Drunix · SettleLeg** and **wCBDC Platform · Debit**, moving **at the same moment**.
3. The log, in the same order as the sequence diagram: `Earmark` → `Earmark ACK` → `LockAsset` → `Commit event: LOCKED`
   → `commit decision + proof` → `Debit` + `SettleLeg` → `Debit receipt` → `Commit event: TRANSFERRED` →
   `SETTLED + proof ref`.
4. **UMI request:** `POST …/ReqSettle/SETTLE-T2BOND-…` with `contractName: InterLedgerContract`, `action: STT3`
   and the SILT + SI13 instructions.
5. Scroll down to **Wallet balances**: HDFC +₹98,316; HSBC −₹98,316 and now holds 1,000 T2BOND.

**Say:**
- "The CSE builds a batch, and the DCE nodes run BFT consensus. One is faulty, but three of four is a quorum."
- "Cash is earmarked on the wCBDC Platform and the bond is locked on Drunix. Only when both are reserved does the
  Proof Service decide the commit. Then the Adapter Hub sends UMI ReqSettle, and debit and transfer happen together."
- "Both legs settle, or neither does."

### Steps 5 and 6 · ReqManage and ReqQueryTxn
**Click:** **Run step 5**, then **Run step 6**.
**Point at:** `ReqManage … PUBLISHED → SETTLED`, then `audit chain verifies: True`, and the final log line
`trade confirmation → HSBC · delivery confirmation → HDFC · proof PRF-…`.
**Say:** "The maker closes the trade with the settlement ID and proof ref. The counterparty verifies it, and both sides
get their confirmation. HSBC ends with ₹401,684, the same figure as the engine's terminal run."

> **Tip:** click any step circle to show that step's request and response again. Nothing is re-sent.

---

## 3. When things go wrong (1:30)

### Quorum lost
**Click:** **CSE scenario → Quorum lost**, then **Run full flow**.
**Point at:** step 4 shows a red ✕; the panel reads "2/4 DCE signatures"; the pill reads "No BFT quorum · batch REJECTED".
**UMI request** says *"Not sent: the CSE rejected the batch…"*. Balances are unchanged, and steps 5–6 are locked.
**Say:** "Two DCE nodes fail, so there's no quorum. The CSE rejects the batch before reserving anything, and no
settlement is ever sent to UMI."

### Lock expires
**Click:** **CSE scenario → Lock expires**, then **Run full flow**.

<img src="images/27-lock-expired.png" width="720" alt="Lock expired">

**Point at:** both lanes marked **released**; the log `Commit event: LOCKED` → `expiry reached before commit decision`
→ `ReleaseLock` → `ReleaseEarmark` → `ABORTING → RELEASED`.
**Say:** "This time the legs were reserved, but the expiry passed before the commit decision. The CSE releases the
lock and the earmark. The owner is unchanged and the cash is free: the alt path in the sequence diagram."

**Click:** set **CSE scenario** back to **Settles**.

---

## 4. Swap and Bid (1:30)

**Click:** **Swap**. **Point at:** the ticket's three legs (two T2BOND assets and a ₹1,790 wCBDC gap).
**Click:** **Run full flow**, then the step 4 circle.
**Say:** "A swap: two bonds on the same Vasicek curve, 98.316 and 96.526, and only the ₹1,790 difference moves in cash.
Step 2 issued one asset on org1 and one on org2, and step 4 settles all three legs atomically."

**Click:** **Bid**. **Point at:** the **Bid book**: Citi 98.255 **WINNER**, HSBC 98.132, BofA 98.073.
**Click:** **Run step 1**. **Point at:** `counterparty: "OPEN_AUCTION"`, the bids and `winningBid` in the request.
**Say:** "HDFC auctions the bond; the best signed bid wins and goes to settlement." Then click **Run full flow** to finish.

---

## 5. Where the price comes from (2:30)

**Click:** **Bond Pricing**. **Point at:** the pipeline strip (r0 7.1199% → P(0,2y) 0.86802 → 98.316 → 85.0% →
8500 bps → ₹41,784).

| Card | Point at | Say |
| --- | --- | --- |
| **1 · Kalman** | 3 quotes → 7.1199% | "Noisy quotes filtered into one starting rate." |
| **2 · Vasicek** | Fan chart (hover); P(0,2y) 0.86802 vs Monte Carlo | "Mean-reverting rates; closed form and 100,000 simulated paths agree within 0.0001." |
| **3 · Bond price** | 98.316 | "Each cashflow discounted on the curve plus a 150 bp spread." |
| **4 · Risk → LTV** | 85.0%, 8500, 98316444 | "Expected shortfall sets the LTV, and these integers are what ReqIssue sent." |
| **5 · Collateral** | Venue_C 30,000 + Venue_A 11,784, 9.00% | "Pledge and borrow; cheapest venue first." |

Live "what-if" moves (pick two or three):

| Change | Result | Line |
| --- | --- | --- |
| **b** → 8.00% | Price **97.738** | "Higher expected rates, lower price." |
| **σ** → 0.030 | Fan widens; price only 98.370 | "Volatility barely moves a short bond in Vasicek." |
| **Spread** → 300 bp | **95.518** | "Worse credit, bigger discount." |
| **ES 99** → 2.00 | LTV **82.0%**, borrow ₹40,309 | "Riskier collateral, less credit." |
| **Borrow share** → 100% | ₹83,568, Venue_A 53,568, **13.00%** | "Utilisation drives the rate." |

**Click:** **Reset to recorded run** before leaving.

> Switching tabs or changing a pricing input starts a fresh trade on Trade Flow. Finish the trade section first, as in
> this running order. The UMI mode is kept.

---

## 6. The engine run (1:00)

**Click:** **Engine Terminal** (click **Show all** if you're short of time).
**Point at:** r0 = 7.1199%, bond price = 98.316, `HDFC=401,684`, `{'Venue_C': 30000, 'Venue_A': 11784}`, **DONE**.
**Say:** "The engine's own command-line run of the same pipeline: same numbers as the UI. It also uses the DCE nodes
and the batch states we just saw."

---

## 7. Close (0:30)

**Say:** "One bond, priced with a mean-reverting model, traded four ways on UMI, coordinated by FastrPay's CSE across
BFT DCE nodes, and settled atomically on Drunix and the wCBDC Platform. When anything fails, nothing moves."

---

## The 3-minute version

1. **Trade Flow:** say one line on the architecture, then **Run full flow**. Narrate step 4 (DCE signatures, Earmark
   + LockAsset, both legs move together), then scroll to balances. *(1:15)*
2. **CSE scenario → Lock expires** → **Run full flow**: released, nothing moved. *(0:30)*
3. **Bond Pricing:** pipeline strip; **b** → 8% (97.738); **Reset to recorded run**. *(0:45)*
4. **Engine Terminal → Show all**, then the **DONE** line. *(0:30)*

---

## Likely questions

| Question | Answer |
| --- | --- |
| Are these real API calls? | In **Live UMI** mode, yes: each step sends its request to the UMI sandbox through the app's `/api/umi` relay, and the response card shows the sandbox's reply and latency. In **Simulated** mode the same requests are built but answered locally. |
| Why go through a relay? | Browsers block direct cross-site calls to the sandbox (CORS). The relay is allow-listed to the five UMI endpoints and one configured base URL. |
| What are org1 and org2? | The UMI sandbox's two institutions. The maker's calls go to org1, the counterparty's to org2. |
| What is the CSE / DCE? | FastrPay's Coordination & Settlement Engine. Each institution runs a DCE node; the nodes agree on each batch by BFT consensus, and the CSE coordinates the Drunix asset leg with the wCBDC cash leg. |
| What does "atomic" mean here? | Cash is earmarked and the asset locked first, and both are then exchanged in one committed step. Before the commit decision, any failure releases both (ReleaseLock + ReleaseEarmark). After commit there is no rollback: legs are retried until final. |
| What if a DCE node misbehaves? | n = 4, f = 1, so 3 signatures are needed. One silent node is tolerated; two cause a REJECTED batch. |
| Why integers on-chain? | Chaincode must be deterministic, so price × 10⁶ and LTV in basis points avoid floating point. |
| Why Vasicek? | Mean-reverting, closed-form zero-coupon prices, easy to explain. It's single-factor, and rates can go negative. |
| Are the banks participating? | No. They're illustrative names only. |

---

## If something goes wrong live

| Symptom | Fix |
| --- | --- |
| UMI connection pill: **Not reachable** | Switch to **Simulated**; the demo is otherwise identical. |
| A step hangs with "Waiting for the UMI sandbox…" | The sandbox is slow. With fallback on it continues after the timeout (25 s by default; set `UMI_TIMEOUT_MS` lower on the deployment). |
| Ticket shows **API ERROR** | Fallback was off. Tick it, then click **Run again**. |
| "relay not available" | The site was deployed without the `api/` folder. Redeploy from `fastrpay-demo` (UMI_INTEGRATION.md § 5). |
| Animation looks frozen | You switched tabs. Stay on the tab; the step still completes. |
| Setup controls greyed out | A run is in progress. Wait for it, or click **Reset**. |
| Numbers don't match the recording | **Bond Pricing → Reset to recorded run**, or refresh. |
| Anything else | Refresh (`F5`). |

---

## Button reference

| Button | Where | What it does |
| --- | --- | --- |
| **Run step N** | Trade Flow | Runs the next step and its UMI call(s) |
| **Run full flow / Run again** | Trade Flow | Runs all remaining steps, or, at the end, starts a fresh trade (new IDs) and runs it |
| **Reset** | Trade Flow | New trade, new IDs |
| **CSE scenario** | Trade Flow | Settles · Quorum lost · Lock expires |
| **Simulated / Live UMI** | UMI connection | Where requests are answered |
| **Test connection** | UMI connection | Checks the sandbox through the relay |
| **Copy as cURL** | UMI request | Copies the exact call, to paste into a terminal |
| Step circles 1–6 | Trade Flow | View any step's animation, request and response |
| **Reset to recorded run** | Bond Pricing | Restores the defaults that reproduce the terminal recording |
| **Replay / Show all / Copy** | Engine Terminal | Re-types, shows or copies the run |
