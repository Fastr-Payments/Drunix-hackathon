# FastrPay Demo: Presenter Guide

How to present the demo once it is open in the browser: what to click, what to point at, and what to say.
For a full description of every feature, see [FEATURES.md](FEATURES.md).

Each part of the script uses three labels:

- **Click** is what to do.
- **Point at** is where the audience should look.
- **Say** gives the talking points. Paraphrase them; don't read them out.

---

## Before you go live (2 minutes)

| ✔ | Check |
| --- | --- |
| ☐ | Open the deployed URL in **Chrome or Edge**, in a fresh tab or window. Close unrelated tabs. |
| ☐ | **Full-screen the browser** (`F11`). On a 1080p screen, set browser zoom to **80–90%** (`Ctrl` + `−`) so the stepper, animation and step detail fit on one screen. |
| ☐ | **Refresh the page** (`F5`). Nothing is saved, so a refresh always returns the demo to its default state. |
| ☐ | Do one dry run of **Run full flow** to warm up fonts and animations. Then refresh again. |
| ☐ | Stay on the browser tab while animations run. Browsers pause animations in hidden or background tabs. |
| ☐ | Bookmark the deep links in case you need to jump: `…/#flow`, `…/#pricing`, `…/#terminal`. |

**Default state after a refresh:** Sell · HDFC Bank (maker) → HSBC (counterparty) · 1,000 units · 1 faulty validator ·
bond fair value **98.316**.

---

## Run of show

| Part | Tab | Time | Feature shown |
| --- | --- | --- | --- |
| 1. Opening | Trade Flow | 0:30 | What the demo is |
| 2. Sell, step by step | Trade Flow | 3:00 | Six API calls and atomic DvP |
| 3. Atomic failure | Trade Flow | 1:00 | BFT quorum, nothing moves |
| 4. Swap | Trade Flow | 1:00 | Three legs, one atomic settlement |
| 5. Bid | Trade Flow | 1:00 | Auction, best bid settles |
| 6. Where the price comes from | Bond Pricing | 2:30 | Kalman → Vasicek → price → LTV → collateral |
| 7. The engine run | Engine Terminal | 1:00 | Same numbers as the CLI run |
| 8. Close | any | 0:30 | Summary |

That's about **10 minutes** in total. For a **3-minute version**, see [the end of this guide](#the-3-minute-version).

---

## 1. Opening (0:30)

<img src="images/01-trade-flow-overview.png" width="720" alt="Trade Flow start screen">

**Point at:** the three tabs in the header, then the **SANDBOX**, **Drunix ledger** and **wCBDC · INR** badges.

**Say:**
- "This is FastrPay's coordination and settlement engine settling a tokenized bond against wholesale CBDC."
- "Four banks take part: HDFC, HSBC, Citi and Bank of America. They're illustrative, and every number is a dummy."
- "We'll trade the bond first, then show where its price comes from, then show that it matches the engine's own
  command-line run."

---

## 2. Sell, step by step (3:00)

Use **Run step** rather than **Run full flow** here, so you control the pace.

**Point at (before clicking):** the **Trade ticket**, Leg A delivers 1,000 BOND-1 from HDFC to HSBC, and Leg B pays
₹98,316 wCBDC from HSBC to HDFC. Both go *through escrow*.

**Say:** "HDFC is selling 1,000 units of a tokenized corporate bond to HSBC at its fair value of 98.316.
The price comes from a Vasicek model. I'll come back to that."

### Step 1 · ReqTransact
**Click:** **Run step 1**.
**Point at:** the packet travelling HDFC → FSP → Ledger → Offer, then the green pill
"SELL_OFFER published · Block #1042". Then the status chips `MAKER_SUBMITTED → CHECKER_APPROVED → PUBLISHED`,
and in **Request preview** `"txnType": "SELL_OFFER"` and `"unitPrice": 98.316`.
**Say:** "The maker records the offer on-chain. Maker-checker approval publishes it, and both banks' signed intents
enter the engine."

### Step 2 · ReqIssue
**Click:** **Run step 2**.
**Point at:** the token arriving in the HDFC wallet. In the **Ledger & engine log** (scroll down), point at
`update_risk(INE-DEMO-001, 8500, 98316444)`.
**Say:** "The bond is minted as a token and becomes ACTIVE. The risk oracle writes the price and the loan-to-value
on-chain *as integers*: 98316444 is the price × 10⁶, and 8500 is 85% in basis points. Chaincode never touches floats."

### Step 3 · ReqQuery
**Click:** **Run step 3**.
**Point at:** the query going out and the response coming back from the read-only ledger.
**Say:** "HSBC independently checks the asset and the offer. The engine validates signatures, KYC, matching terms and
funds before anything is locked."

### Step 4 · ReqSettle (the key moment)
**Click:** **Run step 4**, then stop talking for about 3 seconds and let the animation play.

<img src="images/03-dvp-in-flight.png" width="720" alt="Atomic DvP in flight">

**Point at:**
1. The validator chips lighting up. HDFC, HSBC and Citi **sign**, and BofA stays **silent**: "3/4 signatures · quorum 3".
2. The two packets, **BOND-1 one way and wCBDC the other, moving at the same time**.
3. Scroll down to **Wallet balances**. HDFC is +₹98,316, HSBC is −₹98,316 and holds 1,000 BOND-1.

**Say:**
- "This is delivery-versus-payment. The bond is locked, the cash is earmarked, and only then are both legs exchanged
  in a single atomic step. Either both legs settle or neither does."
- "Four bank validators sign the batch. One is faulty and stays silent, but three of four is still a quorum,
  so the trade goes through."
- "Look at the log: lock, earmark, commit, debit, settle_leg. Every state change carries a hash in an audit chain."

### Steps 5 and 6 · ReqManage and ReqQueryTxn
**Click:** **Run step 5**, then **Run step 6**.
**Point at:** "Transaction SETTLED", then in the log
`audit chain verifies: True reconciliation: {'settled': 1, 'matched': 1, …}`.
**Say:** "The maker closes the trade, and the counterparty verifies the final state. The engine replays the hash chain
and reconciles both ledgers. HSBC ends with ₹401,684, exactly the figure in the engine's terminal output."

> **Tip:** click any step circle to go back and show that step again. It doesn't re-run anything.

---

## 3. Atomic failure (1:00)

**Click:** under **Faulty validators**, select **2**. Then click **Run full flow**.

<img src="images/10-bft-rejected.png" width="720" alt="BFT rejection">

**Point at:** step 4 turns into a red ✕, the validator chips show 2 signed and 2 silent, and the pill reads
"No BFT quorum · batch REJECTED · nothing moved". The trade ticket shows **FAILED**, and **Wallet balances** are
unchanged.

**Say:** "Now two validators fail. Two of four isn't a quorum, so the engine rejects the batch *before* locking anything.
Nothing moved: no half-settled trade and no stuck cash. That's the atomicity guarantee."

**Click:** set **Faulty validators** back to **1** before moving on.

---

## 4. Swap (1:00)

**Click:** **Swap**.

**Point at:** the **Trade ticket** now has three legs: BOND-1 HDFC → HSBC, BOND-2 HSBC → HDFC, and a ₹1,790 wCBDC leg.

**Say:** "A swap exchanges two bonds. Both are priced on the same Vasicek curve: the 2-year bond at 98.316 and a
3-year bond at 96.526. Only the ₹1,790 value gap moves in cash."

**Click:** **Run full flow**. When it finishes, click the **ReqSettle** (step 4) circle.

<img src="images/09-swap-settled.png" width="720" alt="Swap settled">

**Point at:** the three lanes settled together.
**Say:** "Three legs, one atomic settlement."

---

## 5. Bid (1:00)

**Click:** **Bid**.

**Point at:** **Counterparty** now reads "Best bidder", and the new **Bid book** card shows Citi 98.255 (**WINNER**),
HSBC 98.132 and Bank of America 98.073, each with its distance from fair value.

**Say:** "Here HDFC auctions the bond. The other three banks submit signed bids, and the engine takes the best one.
Citi wins at 98.255, slightly under fair value."

**Click:** **Run step 1**. **Point at:** the `[bid]` lines in the log and `"counterparty": "OPEN_AUCTION"` in the
request preview. Then click **Run full flow** to finish. It continues from step 2.

> **Optional, Buy (20 seconds):** click **Buy** and point at the trade ticket: the legs flip. HDFC now pays and HSBC
> delivers. Same six steps.

---

## 6. Where the price comes from (2:30)

**Click:** the **Bond Pricing** tab.

<img src="images/14-pricing-overview.png" width="720" alt="Bond Pricing tab">

**Point at:** the pipeline strip: r0 7.1199% → P(0,2y) 0.86802 → 98.316 → 85.0% → 8500 bps → ₹41,784.

**Say:** "This is the pipeline behind that 98.316, computed live in the browser."

Walk through the cards from left to right and top to bottom:

| Card | Point at | Say |
| --- | --- | --- |
| **1 · Kalman** | Three quotes → 7.1199%; gain k falling 0.498 → 0.333 | "Noisy market quotes are filtered into one clean starting rate. The filter trusts new quotes less as it becomes more confident." |
| **2 · Vasicek** | Fan chart; hover over it to show the tooltip | "Rates are mean-reverting: they wander but get pulled back toward 7%. P(0,2y) has a closed form, 0.86802, and 100,000 Monte Carlo paths land within 0.0001 of it." |
| **3 · Bond price** | Year 1 and 2 rows, then **98.316** | "Each cashflow is discounted on the Vasicek curve plus a 150 bp credit spread." |
| **4 · Risk → LTV** | `1 − (10% + 4 × 1.14%) = 85.0%`, ltvBps 8500, priceE6 | "Expected shortfall drives a dynamic loan-to-value, which is written on-chain as integers." |
| **5 · Collateral** | Venue_C 30,000 + Venue_A 11,784, rate 9.00% | "The bond can be pledged to borrow against. The router fills the cheapest venue first." |

### Live "what-if" moves (pick two or three)

Make each change, call out the new number, and move on. The Monte Carlo tile shows **running** for about a second
after a rate change, which is expected.

| Change | Result to call out | Line to say |
| --- | --- | --- |
| Drag **b** (long-run rate) to **8.00%** | Price **97.738**, P(0,2y) 0.86263 | "Higher expected rates, lower bond price." |
| Drag **σ** to **0.030** | The fan chart **widens a lot**, but the price only moves to 98.370 | "More uncertainty, wider paths. In Vasicek, volatility barely moves the price of a short bond." |
| Set **Spread** to **300** bp | Price **95.518** | "Worse credit means a bigger discount." |
| Set **ES 99** to **2.00** | LTV **82.0%**, borrow ₹40,309 | "Riskier collateral means you can borrow less against it." |
| Drag **Borrow share** to **100%** | Borrow ₹83,568, Venue_A takes 53,568, rate **13.00%** | "Higher utilisation means a higher rate, and the router spills into the next venue." |

**Optional tie-back (30 seconds):** with **b** at 8%, open **Trade Flow**. It reopens on the default Sell trade, and
the ticket now shows unit price 97.738 and ₹97,738. "The trade uses the live model price." Then return to
**Bond Pricing**.

**Click:** **Reset to recorded run** before you leave this tab.

> Switching tabs, or changing any pricing input, starts a fresh trade on the Trade Flow tab. Finish the trade
> section before visiting the other tabs, as in this running order.

---

## 7. The engine run (1:00)

**Click:** the **Engine Terminal** tab. The output types itself out. Click **Show all** if you're short of time.

<img src="images/20-terminal-replay.png" width="720" alt="Engine terminal">

**Point at:** STEP 1 r0 = 7.1199%, STEP 3 bond price = 98.316, STEP 5 `HDFC=401,684`, STEP 6
`{'Venue_C': 30000, 'Venue_A': 11784}`, and the final **DONE** line.

**Say:** "This is the engine's own command-line run of the same pipeline: Kalman, Vasicek, bond price, LTV,
chain oracle, BFT DvP and the collateral loop, all on one bond. Every number matches what we just saw in the UI.
And it's live: change an input on the pricing tab and the run changes."

---

## 8. Close (0:30)

**Say:**
- "One bond, priced with a mean-reverting rate model, traded four ways between four banks, and settled atomically
  against wholesale CBDC with a fault-tolerant validator quorum and a verifiable audit trail."
- "Settlement takes seconds instead of days, with no counterparty exposure in between."

---

## The 3-minute version

1. **Trade Flow:** say one line of context, then click **Run full flow** and narrate step 4 as it happens (validators
   sign, both legs move together). Scroll to **Wallet balances**. *(1:15)*
2. Set **Faulty validators** to **2** and click **Run full flow**: rejected, nothing moved. *(0:30)*
3. **Bond Pricing:** point at the pipeline strip, drag **b** to 8% (price 97.738), then **Reset to recorded run**.
   *(0:45)*
4. **Engine Terminal:** click **Show all** and point at the **DONE** line. *(0:30)*

---

## Likely questions

| Question | Answer |
| --- | --- |
| Is this connected to a real ledger or CBDC? | No. It's a browser-only simulation with dummy data. The maths is real; the ledger, gateway and validators are simulated to show the flow. |
| What does "atomic" mean here? | Both legs are reserved first (bond locked, cash earmarked) and then exchanged in one step. If anything fails before the commit, both reservations are released. |
| What if a validator misbehaves? | With n = 4 and f = 1, the engine needs 2f + 1 = 3 signatures. One faulty node is tolerated; two cause a rejection before anything is locked. |
| Why integers on-chain? | Chaincode must be deterministic across nodes, and floating point isn't. Price × 10⁶ and LTV in basis points avoid that. |
| Why Vasicek? | It's mean-reverting, has a closed-form zero-coupon price and is simple to explain. Its known limits are that it's a single factor and rates can go negative. |
| Why is Monte Carlo slightly off the closed form? | Sampling noise. 100,000 paths give a standard error around 0.00003. |
| Where do VaR and ES come from? | The engine's `risk_metrics()`. In the demo they're inputs taken from that run, so you can see how the LTV responds. |
| What about the expiry? | Each trade has a one-hour settlement window. In the engine, expiry or a lock failure before commit takes the ABORTING → RELEASED path. The demo shows the BFT-rejection path. |
| Are these banks participating? | No. They're illustrative names only. |

---

## If something goes wrong live

| Symptom | Fix |
| --- | --- |
| Animation looks frozen or packets don't move | You probably switched tabs or windows. Stay on the tab. The step still completes, and **Run again** replays it. |
| Setup controls are greyed out | A run is in progress. Wait for it to finish, or click **Reset**. |
| Trade Flow reset itself | Expected after switching tabs (Trade Flow reopens on the default Sell trade) or after changing a pricing input (the trade is rebuilt at the new price). |
| Numbers don't match the recording | Click **Reset to recorded run** on the Bond Pricing tab, or refresh the page. |
| Monte Carlo shows "running" | It recomputes for about a second after a rate change. |
| Anything else | Refresh (`F5`). Nothing is saved, so a refresh always returns to the default state. |

---

## Button reference

| Button | Where | What it does |
| --- | --- | --- |
| **Run step N** | Trade Flow | Runs the next step only. Reads "All steps done" or "Stopped at step 4" at the end. |
| **Run full flow / Run again** | Trade Flow | Runs all remaining steps (about 16 s), or replays the same trade from the start. |
| **Reset** | Trade Flow | New trade with new IDs. Keeps your setup choices. |
| Step circles 1–6 | Trade Flow | View any step's animation, details and payload without running it. |
| **Copy** | Request preview | Copies the JSON payload. |
| **See pricing →** | Trade ticket | Jumps to the Bond Pricing tab. |
| **Reset to recorded run** | Bond Pricing | Restores the defaults that reproduce the terminal recording. |
| **Replay / Show all / Copy** | Engine Terminal | Re-types the run, shows it at once, or copies it as text. |
