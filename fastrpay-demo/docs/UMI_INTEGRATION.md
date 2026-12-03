# UMI API Integration

How the demo calls the **UMI sandbox** APIs (`ReqTransact`, `ReqIssue`, `ReqQuery`, `ReqSettle`, `ReqManage`),
how to run it locally and on Vercel, and how to check that it works.

- UMI Playground: `https://sandbox.nfinite.in/umi5000/umi-playground`
- UMI API base: `https://sandbox.nfinite.in/umi5000/umi/v1/{org}` (orgs `org1`, `org2`)

---

## 1. How it fits together

```mermaid
flowchart LR
    subgraph Browser["Browser · FastrPay demo"]
        UI["Trade Flow tab<br/>Simulated | Live UMI"]
    end
    subgraph Host["Vercel (or Vite dev server)"]
        R["/api/umi relay<br/>api/umi.js → server/umi-proxy.js"]
    end
    subgraph UMI["UMI sandbox · nfinite"]
        O1["/umi/v1/org1<br/>maker"]
        O2["/umi/v1/org2<br/>counterparty"]
    end
    M["mock UMI<br/>npm run mock:umi"]
    UI -- "POST /api/umi {org, endpoint, id, params, payload}" --> R
    R -- "POST {UMI_BASE_URL}/{org}/{Endpoint}/{id}?action=…&type=T2BOND<br/>Content-Type + UseCase-Id" --> O1
    R --> O2
    R -. "UMI_BASE_URL=http://localhost:5050/umi/v1" .-> M
```

**Why a relay?** Browsers block direct calls to the sandbox (CORS), and the relay keeps the target URL in one
server-side setting. It is **not** an open proxy: the host comes only from `UMI_BASE_URL`, endpoints are allow-listed
(`ReqTransact`, `ReqIssue`, `ReqQuery`, `ReqSettle`, `ReqManage`), orgs must match `org1`–`org99`, IDs and query
values are pattern-checked, and bodies are capped at 64 KB.

The same relay code runs in three places:

| Where | File | Used by |
| --- | --- | --- |
| Vercel serverless function | `api/umi.js` | the deployed site |
| Vite dev / preview middleware | `vite.config.js` | `npm run dev`, `npm run dev:mock`, `npm run preview` |
| CLI | `scripts/check-umi.mjs` | `npm run check:umi` |

---

## 2. Which call each step makes

The **maker's** institution is `org1` and the **counterparty's** is `org2`. Every call is `POST`, with headers
`Content-Type: application/json` and `UseCase-Id: dvp-t2bond-001`.

| Step | UMI call | Org | URL (after the base) | Contract · method |
| --- | --- | --- | --- | --- |
| 1 | ReqTransact | org1 | `/org1/ReqTransact/{txn-id}?action=CREATE&type=T2BOND` | TransactionContract · Create |
| 2 | ReqIssue (one per T2BOND; two for Swap) | issuer's org | `/orgN/ReqIssue/{asset-id}?action=CREATE&type=T2BOND` | TokenizedAssetContract · Create |
| 3 | ReqQuery × 2 (asset, then transaction) | org2 | `/org2/ReqQuery/{asset-id}`, `/org2/ReqQuery/{txn-id}` | TokenizedAssetContract / TransactionContract · QueryById |
| 4 | ReqSettle (only when the CSE reaches COMMIT_DECIDED) | org1 | `/org1/ReqSettle/{settlement-id}` | InterLedgerContract · Settle, `context.action = "STT3"` |
| 5 | ReqManage | org1 | `/org1/ReqManage/{txn-id}?action=UPDATE&type=T2BOND` | TransactionContract · Update |
| 6 | ReqQueryTxn | org2 | `/org2/ReqQuery/{txn-id}` | TransactionContract · QueryById |

When the CSE **rejects** the batch (Quorum lost) or **aborts** it (Lock expires), steps 4–6 send nothing: no settlement
is ever instructed. The UI and log say so.

### IDs (UMI naming conventions)

| Entity | Pattern | Example |
| --- | --- | --- |
| Asset ID | `{TYPE}-{ORG}-{YEAR}-{SEQ}` | `T2BOND-HDFC-2026-FLOW-k3x9q2ab` |
| Transaction ID | `TXN-{ACTION}-{ORG}-{YEAR}-{SEQ}` | `TXN-OFFER-HDFC-2026-FLOW-k3x9q2ab` (ACTION = OFFER, BUY, SWAP, BID) |
| Settlement ID | `SETTLE-{TYPE}-{YEAR}-{SEQ}` | `SETTLE-T2BOND-2026-FLOW-k3x9q2ab` |
| Request ID | `{org}-{action}-{type}-{seq}` | `hdfc-issue-t2bond-001-flow-k3x9q2ab` |
| UseCase ID | `dvp-{type}-{seq}` | `dvp-t2bond-001` |

`FLOW-<run id>` stands in for `{SEQ}`, as in the Playground's own runs, so every demo run writes fresh records.

### Example: step 1 request

```http
POST https://sandbox.nfinite.in/umi5000/umi/v1/org1/ReqTransact/TXN-OFFER-HDFC-2026-FLOW-k3x9q2ab?action=CREATE&type=T2BOND
Content-Type: application/json
UseCase-Id: dvp-t2bond-001
```
```json
{
  "context": {
    "requestId": "hdfc-transact-sell-offer-001-flow-k3x9q2ab",
    "isAsync": true,
    "isUBCCompliant": true,
    "networkId": "mychannel",
    "wrapperContract": "sandboxcontract",
    "contractName": "TransactionContract",
    "methodName": "Create",
    "meta": {}
  },
  "payload": {
    "type": "transaction",
    "txnId": "TXN-OFFER-HDFC-2026-FLOW-k3x9q2ab",
    "txnType": "SELL_OFFER",
    "maker": "HDFC",
    "counterparty": "HSBC",
    "assetId": "T2BOND-HDFC-2026-FLOW-k3x9q2ab",
    "isin": "INE-DEMO-001",
    "quantity": 1000,
    "unitPrice": 98.316,
    "notional": 98316,
    "currency": "INR-wCBDC",
    "settlementType": "STT3",
    "expirySeconds": 3600,
    "status": "MAKER_SUBMITTED"
  }
}
```

The app shows every request like this in the **UMI request** card, with **Copy as cURL**, and shows the reply in the
**UMI response** card.

![UMI request card](images/24-umi-request.png)
![UMI response card](images/25-umi-response.png)

### What is confirmed and what is inferred

All request bodies are built in one file, [`src/umi/requests.js`](../src/umi/requests.js), with this split written
at the top:

| Confirmed from the UMI Playground | Inferred (check in the Playground's API Explorer) |
| --- | --- |
| Base URL, `org1`/`org2`, POST, `Content-Type`, `UseCase-Id` | Business fields inside each `payload` beyond those listed on the left |
| The `context` block: `requestId`, `isAsync`, `isUBCCompliant`, `networkId: "mychannel"`, `wrapperContract: "sandboxcontract"`, `contractName`, `methodName`, `meta` | `methodName` for ReqIssue (`Create`), ReqSettle (`Settle`) and ReqManage (`Update`) |
| ReqTransact: `?action=CREATE&type=T2BOND`, `TransactionContract.Create`, `payload.type: "transaction"` | Query params for ReqIssue (`action=CREATE&type=T2BOND`) and ReqManage (`action=UPDATE&type=T2BOND`) |
| ReqIssue: `TokenizedAssetContract` | |
| ReqSettle: `InterLedgerContract`, `context.action: "STT3"`, `context.meta.contentType` | |
| ReqManage: `TransactionContract` | |
| ReqQuery / ReqQueryTxn: `QueryById`, top-level `requestId`, `payload.meta { id, collectionName: "", payloadRequired: "true" }` (complete body seen) | |
| Response envelope: `requestId`, `status: "SUCCESS"`, `code: "200"` | |

To adjust a payload, edit `src/umi/requests.js` only. The relay, UI and logs pick it up automatically.

> **Sandbox status when this was built (3 Dec 2026):** every path under `sandbox.nfinite.in/umi5000` returned
> `504 upstream request timeout` from the sandbox's own gateway, so the live path was tested end-to-end against the
> bundled mock (`npm run mock:umi`) and the error handling against the real, unreachable sandbox. Run
> `npm run check:umi` when the sandbox is back to confirm the payloads are accepted.

---

## 3. Run it locally

Requirements: Node.js 18 or newer.

```powershell
cd fastrpay-demo
npm install
```

### a) Simulated (no network)
```powershell
npm run dev
```
Open `http://localhost:5173`. Leave **UMI connection** on **Simulated**: every request is built exactly as for the
sandbox and answered locally.

### b) Live against the UMI sandbox
```powershell
npm run dev
```
In **Trade Flow → UMI connection**, choose **Live UMI**. The app runs **Test connection** at once. If the pill says
**UMI reachable**, press **Run full flow**: every step now sends its real request through `/api/umi`.

### c) Live against the local mock (rehearsals, or while the sandbox is down)
Two terminals:
```powershell
npm run mock:umi
```
```powershell
npm run dev:mock
```
`dev:mock` loads `.env.mock`, which points the relay at `http://localhost:5050/umi/v1`. Choose **Live UMI** in the app.

![UMI connection card](images/23-umi-connection.png)

### Check the API without the UI
```powershell
npm run check:umi
```
This sends the six calls of a Sell trade (HDFC → HSBC) through the relay code and prints each status. Add `SWAP`,
`BUY` or `BID` after the command to try other types. Against the mock:
```powershell
$env:UMI_BASE_URL='http://localhost:5050/umi/v1'; npm run check:umi
```

Expected output against the mock:
```
1  ReqTransact  /org1/ReqTransact/TXN-OFFER-HDFC-2026-FLOW-…?action=CREATE&type=T2BOND  967 ms  200 SUCCESS SELL_OFFER published
2  ReqIssue     /org1/ReqIssue/T2BOND-HDFC-2026-FLOW-…?action=CREATE&type=T2BOND        466 ms  200 SUCCESS asset issued
3  ReqQuery     /org2/ReqQuery/T2BOND-HDFC-2026-FLOW-…                                  1015 ms 200 SUCCESS query ok
3  ReqQuery     /org2/ReqQuery/TXN-OFFER-HDFC-2026-FLOW-…                               1185 ms 200 SUCCESS query ok
4  ReqSettle    /org1/ReqSettle/SETTLE-T2BOND-2026-FLOW-…                               953 ms  200 SUCCESS DvP settled (STT3)
5  ReqManage    /org1/ReqManage/TXN-OFFER-HDFC-2026-FLOW-…?action=UPDATE&type=T2BOND    1042 ms 200 SUCCESS transaction SETTLED
6  ReqQuery     /org2/ReqQuery/TXN-OFFER-HDFC-2026-FLOW-…                               764 ms  200 SUCCESS query ok

All calls succeeded.
```

---

## 4. Configuration

Set these as environment variables: in a `.env` file locally (copy `.env.example`), or in **Vercel → Project →
Settings → Environment Variables**. All are optional.

| Variable | Default | Meaning |
| --- | --- | --- |
| `UMI_BASE_URL` | `https://sandbox.nfinite.in/umi5000/umi/v1` | Where the relay sends calls; `/{org}/{Endpoint}/{id}` is appended |
| `UMI_TIMEOUT_MS` | `25000` | Per-call timeout. The sandbox answered in about 4 s in the Playground recording. Lower it (e.g. `8000`) for snappier fallbacks in a demo |
| `UMI_USECASE_ID` | `dvp-t2bond-001` | Default `UseCase-Id` header |

---

## 5. Deploy to Vercel

The `api/` folder is what makes live mode work. A static-only host (no functions) still serves the demo, but
**Live UMI** then reports "relay not available".

**Option A: CLI, from the app folder (simplest)**
```powershell
cd fastrpay-demo
npx vercel --prod
```
Vercel detects Vite, builds `dist/` and deploys `api/umi.js` as a function (`maxDuration` 30 s, set in
`fastrpay-demo/vercel.json`).

**Option B: import the Git repository** in the Vercel dashboard and set **Root Directory** to `fastrpay-demo`.
If you leave the root directory at the repository root instead, the root `vercel.json` builds `fastrpay-demo`, and
the root `api/umi.js` re-exports the same function. `.vercelignore` keeps recordings and other files out of CLI uploads.

**After deploying**, open the site, choose **Live UMI** and check the **Test connection** pill. Or call the relay
directly:
```powershell
curl "https://<your-app>.vercel.app/api/umi?op=config"
curl "https://<your-app>.vercel.app/api/umi?op=health&org=org1"
```

---

## 6. What happens when a call fails

| Situation | What you see |
| --- | --- |
| Sandbox down or slow | Response card: `LIVE · NO RESPONSE · 25000 ms` and `timeout after 25000 ms`; log line `FAILED …` |
| Sandbox returns an error | Response card shows the HTTP status and UMI's error body |
| **Fallback on** (default) | The step continues with the simulated result; the card adds `fallback: simulated result used` |
| **Fallback off** | The flow stops at that step; the ticket shows **API ERROR** |
| Site deployed without `api/` | "relay not available (HTTP 404)…" |

Switching to **Live UMI** runs **Test connection** automatically and warns if the sandbox isn't answering, so you can
switch back to **Simulated** before presenting.
