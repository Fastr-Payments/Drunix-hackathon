# FastrPay · Tokenized Bond DvP Demo

A clean, self-contained demo of the FastrPay coordination & settlement engine.
Everything runs in the browser with dummy numbers. There is no backend, no wallet and no keys.

| Tab | What it shows |
| --- | --- |
| **Trade Flow** | The six-call DvP lifecycle (`ReqTransact → ReqIssue → ReqQuery → ReqSettle → ReqManage → ReqQueryTxn`) for **Sell, Buy, Swap and Bid** between HDFC Bank, HSBC, Citi Bank and Bank of America. Includes a live animation, request payloads, the ledger/engine log, wallet balances and BFT validators (set 2 faulty nodes to watch an atomic rejection). |
| **Bond Pricing** | The quant pipeline from `examples/basic_example.py`: Kalman-filtered starting rate → Vasicek short-rate model (sliders, fan chart, 100k-path Monte Carlo check) → bond price → ES-driven LTV → on-chain integers → collateral loop with smart order routing. |
| **Engine Terminal** | The terminal output of the engine run, regenerated live from the pricing tab. With default inputs it reproduces the recorded run (r0 7.1199%, P(0,2y) 0.86802, price 98.316, LTV 85.0%, borrow ₹41,784). |

Bank names are illustrative participants only. No affiliation or endorsement is implied.

## Docs

- [docs/FEATURES.md](docs/FEATURES.md): every feature, with screenshots and diagrams
- [docs/PRESENTER_GUIDE.md](docs/PRESENTER_GUIDE.md): click-by-click script for presenting the demo live

## Run locally

```bash
cd fastrpay-demo
npm install
npm run dev            # http://localhost:5173
npm run check:quant    # verifies the pricing engine against the recorded run
npm run build          # production build in dist/
```

## Deploy to Vercel

**Option A: CLI, from this folder**

```bash
cd fastrpay-demo
npx vercel --prod
```

**Option B: import the Git repo in the Vercel dashboard.** Either set **Root Directory** to `fastrpay-demo`
(Vercel detects Vite), or leave it at the repo root: the root `vercel.json` installs and builds this folder
and serves `fastrpay-demo/dist`.

## Layout

```
src/
  lib/quant.js        Kalman, Vasicek (closed form + Monte Carlo), bond pricing, LTV, collateral, router
  lib/flow.js         Trade builder for SELL / BUY / SWAP / BID, the 6 steps, BFT quorum, balances
  lib/terminal.js     Rebuilds the engine's terminal output from live numbers
  lib/banks.js        Demo participants
  components/         TradeFlow, LiveAnimation, BondPricing, RateChart, TerminalReplay, ui
scripts/check-quant.mjs   Regression check against the recorded engine run
```
