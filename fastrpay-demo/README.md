# FastrPay · Tokenized Bond DvP Demo

A demo of FastrPay's Coordination & Settlement Engine (**CSE / DCE**) settling a tokenized bond (**T2BOND** on
**Drunix**) against wholesale CBDC (**wCBDC Platform**). Trades go through the **Marketplace / UMI** APIs, which
the app can call **live on the UMI sandbox** or simulate locally.

| Tab | What it shows |
| --- | --- |
| **Trade Flow** | The six UMI calls (`ReqTransact → ReqIssue → ReqQuery → ReqSettle → ReqManage → ReqQueryTxn`) for **Sell, Buy, Swap and Bid** between HDFC Bank, HSBC, Citi Bank and Bank of America. Includes live animation, real request and response panels, the CSE batch (DCE BFT consensus, Earmark / LockAsset / Debit / SettleLeg), balances, and three CSE scenarios: settles, quorum lost, lock expires. |
| **Bond Pricing** | Kalman-filtered rate → Vasicek model (sliders, fan chart, 100k-path Monte Carlo) → bond price → ES-driven LTV → on-chain integers → collateral loop. |
| **Engine Terminal** | The `examples/basic_example.py` run, regenerated from live numbers. With defaults it matches the recording (r0 7.1199%, P(0,2y) 0.86802, price 98.316, LTV 85.0%, borrow ₹41,784). |

**Live demo: [fastrpay-demo.vercel.app](https://fastrpay-demo.vercel.app)**

Bank names are illustrative participants only. No affiliation or endorsement is implied.

## Docs

- [docs/UMI_INTEGRATION.md](docs/UMI_INTEGRATION.md): how the UMI APIs are wired, what each step sends, running locally (simulated, live, mock), configuration and Vercel deployment
- [docs/PRESENTER_GUIDE.md](docs/PRESENTER_GUIDE.md): click-by-click script for presenting the demo
- [docs/FEATURES.md](docs/FEATURES.md): every feature with screenshots, plus the naming map to the workflow diagrams

## Quick start

```bash
cd fastrpay-demo
npm install
npm run dev               # http://localhost:5173 (Simulated by default; choose "Live UMI" in the app)
```

| Command | What it does |
| --- | --- |
| `npm run dev` | App + `/api/umi` relay pointed at the UMI sandbox |
| `npm run mock:umi` | Local UMI stand-in on :5050 (for rehearsals or when the sandbox is down) |
| `npm run dev:mock` | App + relay pointed at the mock (run `mock:umi` first) |
| `npm run check:umi` | Sends the six UMI calls from the CLI and prints each status |
| `npm run check:quant` | Verifies the pricing engine against the recorded run |
| `npm run build` | Production build in `dist/` |

## Deploy to Vercel

```bash
cd fastrpay-demo
npx vercel --prod
```

Or import the repository in Vercel with **Root Directory = `fastrpay-demo`**. The `api/umi.js` function is what
makes **Live UMI** work. Optional environment variables: `UMI_BASE_URL`, `UMI_TIMEOUT_MS`, `UMI_USECASE_ID`
(see `.env.example`).

## Layout

```
api/umi.js              Vercel function: /api/umi relay to the UMI sandbox
server/umi-proxy.js     Relay logic shared by Vercel, Vite dev/preview and the CLI check
src/umi/                UMI request builders (requests.js) and browser client (client.js)
src/lib/                flow.js (trades, steps, CSE scenarios), quant.js (pricing), terminal.js, banks.js
src/components/         TradeFlow, LiveAnimation, BondPricing, RateChart, TerminalReplay, ui
scripts/                mock-umi.mjs, check-umi.mjs, check-quant.mjs
docs/                   Guides and screenshots
```
