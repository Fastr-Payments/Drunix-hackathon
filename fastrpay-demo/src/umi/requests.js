// UMI request builders: one place that defines every call the demo makes.
//
// Source: the UMI Playground (sandbox.nfinite.in/umi5000/umi-playground), from the
// Flow Walkthrough request previews and the API Explorer.
//   CONFIRMED  base URL  https://sandbox.nfinite.in/umi5000/umi/v1/{org}
//   CONFIRMED  headers   Content-Type: application/json, UseCase-Id: dvp-t2bond-001
//   CONFIRMED  context   requestId, isAsync, isUBCCompliant, networkId "mychannel",
//                        wrapperContract "sandboxcontract", contractName, methodName, meta
//   CONFIRMED  ReqTransact   POST /ReqTransact/{txn-id}?action=CREATE&type=T2BOND,
//                            TransactionContract.Create, payload.type "transaction"
//   CONFIRMED  ReqIssue      POST /ReqIssue/{asset-id}, TokenizedAssetContract
//   CONFIRMED  ReqQuery      POST /ReqQuery/{id}, top-level requestId, payload.meta
//                            { id, collectionName: "", payloadRequired: "true" }
//   CONFIRMED  ReqSettle     POST /ReqSettle/{settlement-id}, InterLedgerContract,
//                            context.action "STT3", context.meta.contentType
//   CONFIRMED  ReqManage     POST /ReqManage/{txn-id}, TransactionContract
//   CONFIRMED  ReqQueryTxn   POST /ReqQuery/{txn-id}, TransactionContract.QueryById
//   INFERRED   the business fields inside each `payload` (beyond the above), the
//              methodName of ReqIssue / ReqSettle / ReqManage, and the query params of
//              ReqIssue / ReqManage. Check them in the Playground's API Explorer and
//              adjust here; nothing else in the app needs to change.
//
// IDs follow the Playground's naming conventions:
//   Asset ID  {TYPE}-{ORG}-{YEAR}-{SEQ}     T2BOND-HDFC-2026-FLOW-k3x9q2ab
//   Txn ID    TXN-{ACTION}-{ORG}-{YEAR}-{SEQ}  TXN-OFFER-HDFC-2026-FLOW-k3x9q2ab
//   Settle ID SETTLE-{TYPE}-{YEAR}-{SEQ}    SETTLE-T2BOND-2026-FLOW-k3x9q2ab
//   Request   {org}-{action}-{type}-{seq}   hdfc-issue-t2bond-001-flow-k3x9q2ab
// ("FLOW-<run id>" stands in for SEQ so every demo run writes fresh records, as the
//  Playground itself does.)

export const UMI = {
  networkId: 'mychannel',
  wrapperContract: 'sandboxcontract',
  assetType: 'T2BOND',
  useCaseId: 'dvp-t2bond-001',
  displayBase: 'https://sandbox.nfinite.in/umi5000/umi/v1',
};

const context = (requestId, contractName, methodName, extra = {}) => ({
  requestId,
  isAsync: true,
  isUBCCompliant: true,
  networkId: UMI.networkId,
  wrapperContract: UMI.wrapperContract,
  contractName,
  methodName,
  meta: {},
  ...extra,
});

const queryById = (requestId, contractName, id) => ({
  requestId,
  context: { requestId, isUBCCompliant: true, networkId: UMI.networkId, wrapperContract: UMI.wrapperContract, contractName, methodName: 'QueryById', meta: {} },
  payload: { meta: { id, collectionName: '', payloadRequired: 'true' } },
});

const rid = (who, action, type, t) => `${who.toLowerCase()}-${action}-${type}-001-flow-${t.runId}`;

/** A request the relay understands: POST /api/umi with this object. */
const req = (label, org, endpoint, id, params, body) => ({ label, org, endpoint, id, params, useCaseId: UMI.useCaseId, payload: body });

export function displayPath(r) {
  const qs = new URLSearchParams(r.params || {}).toString();
  return `/${r.org}/${r.endpoint}/${r.id}${qs ? `?${qs}` : ''}`;
}

/** Requests for step i (0-based). Returns [] when the step sends nothing. */
export function umiRequests(i, t, pricing) {
  const offerType = t.offer.toLowerCase().replace('_', '-');
  switch (i) {
    case 0: // ReqTransact: maker publishes the offer
      return [req('Create transaction', t.orgs.maker, 'ReqTransact', t.txnId, { action: 'CREATE', type: UMI.assetType }, {
        context: context(rid(t.maker.id, 'transact', offerType, t), 'TransactionContract', 'Create'),
        payload: {
          type: 'transaction',
          txnId: t.txnId,
          txnType: t.offer,
          maker: t.maker.id,
          counterparty: t.type === 'BID' ? 'OPEN_AUCTION' : t.cpty.id,
          assetId: t.assets[0].id,
          isin: t.assets[0].isin,
          quantity: t.units,
          ...(t.type === 'BID'
            ? { reservePrice: +(t.p1 - 0.5).toFixed(3), bids: t.bids.map((b) => ({ bidder: b.bank.id, price: b.price })), winningBid: { bidder: t.cpty.id, price: t.unitPrice } }
            : { unitPrice: t.unitPrice }),
          ...(t.type === 'SWAP' ? { receiveAssetId: t.assets[1].id, receiveIsin: t.assets[1].isin, receiveQuantity: t.units, cashAdjustment: t.legs.find((l) => l.kind === 'cash')?.amount ?? 0 } : {}),
          notional: t.notional,
          currency: 'INR-wCBDC',
          settlementType: 'STT3',
          expirySeconds: t.expiry,
          status: 'MAKER_SUBMITTED',
        },
      })];

    case 1: // ReqIssue: issuer mints the T2BOND token(s)
      return t.assets.map((a) => req(`Issue ${a.label}`, t.orgOf(a.issuer), 'ReqIssue', a.id, { action: 'CREATE', type: UMI.assetType }, {
        context: context(rid(a.issuer.id, 'issue', 't2bond', t), 'TokenizedAssetContract', 'Create'),
        payload: {
          type: 'asset',
          assetId: a.id,
          assetType: UMI.assetType,
          isin: a.isin,
          description: a.desc,
          issuer: a.issuer.id,
          owner: a.issuer.id,
          quantity: t.units,
          faceValue: 100,
          couponRate: a.coupon,
          maturityYears: a.years,
          rating: 'AA (demo)',
          priceE6: Math.round(a.price * 1e6),
          ltvBps: pricing.risk.ltvBps,
          status: 'ACTIVE',
        },
      }));

    case 2: // ReqQuery: counterparty reads asset + offer
      return [
        req('Query asset', t.orgs.cpty, 'ReqQuery', t.assets[0].id, {}, queryById(rid(t.orgs.cpty, 'query', 't2bond', t), 'TokenizedAssetContract', t.assets[0].id)),
        req('Query transaction', t.orgs.cpty, 'ReqQuery', t.txnId, {}, queryById(rid(t.orgs.cpty, 'query', offerType, t), 'TransactionContract', t.txnId)),
      ];

    case 3: // ReqSettle: the CSE's Adapter Hub instructs the STT3 DvP, only once COMMIT_DECIDED
      if (!t.ok) return [];
      return [req('Settle STT3', t.orgs.maker, 'ReqSettle', t.settlementId, {}, {
        context: context(`settle-${offerType}-001-flow-${t.runId}`, 'InterLedgerContract', 'Settle', { action: 'STT3', meta: { contentType: 'application/json' } }),
        payload: {
          settlementId: t.settlementId,
          txnId: t.txnId,
          batchId: t.batchId,
          settlementType: 'STT3',
          instructions: t.legs.map((l) => (l.kind === 'asset'
            ? { type: 'SILT', assetId: l.assetId, quantity: l.units, from: l.from.id, to: l.to.id }
            : { type: 'SI13', currency: 'INR-wCBDC', amount: l.amount, from: l.from.id, to: l.to.id })),
          proof: { commitment: t.commitment, signers: t.signers.map((b) => `DCE-${b.id}`), quorum: t.quorum },
        },
      })];

    case 4: // ReqManage: maker closes the transaction
      if (!t.ok) return [];
      return [req('Update to SETTLED', t.orgs.maker, 'ReqManage', t.txnId, { action: 'UPDATE', type: UMI.assetType }, {
        context: context(`settle-${offerType}-001-flow-${t.runId}`, 'TransactionContract', 'Update'),
        payload: {
          txnId: t.txnId,
          status: 'SETTLED',
          settlementId: t.settlementId,
          proofRef: t.proofRef,
          newOwners: Object.fromEntries(t.legs.filter((l) => l.kind === 'asset').map((l) => [l.assetId, l.to.id])),
        },
      })];

    default: // ReqQueryTxn: counterparty verifies the final state
      if (!t.ok) return [];
      return [req('Verify transaction', t.orgs.cpty, 'ReqQuery', t.txnId, {}, queryById(rid(t.orgs.cpty, 'query', offerType, t), 'TransactionContract', t.txnId))];
  }
}

/** What the UMI sandbox would answer, for Simulated mode (same envelope as the real one). */
export function simulateResponse(r, i, t, block) {
  const p = r.payload.payload || {};
  const data = {
    ReqTransact: () => ({ id: r.id, txnType: p.txnType, status: 'PUBLISHED', history: ['MAKER_SUBMITTED', 'CHECKER_APPROVED', 'PUBLISHED'] }),
    ReqIssue: () => ({ id: r.id, assetType: p.assetType, owner: p.owner, quantity: p.quantity, status: 'ACTIVE' }),
    ReqQuery: () => (r.id === t.txnId
      ? { id: r.id, txnType: t.offer, status: i >= 4 ? 'SETTLED' : 'PUBLISHED' }
      : { id: r.id, owner: t.assets[0].issuer.id, quantity: t.units, status: 'ACTIVE', priceE6: Math.round(t.assets[0].price * 1e6) }),
    ReqSettle: () => ({ id: r.id, status: 'SETTLED', legs: p.instructions.map((x) => ({ type: x.type, status: 'TRANSFERRED' })) }),
    ReqManage: () => ({ id: r.id, status: 'SETTLED', settlementId: p.settlementId }),
  }[r.endpoint]();
  return {
    XMLName: { Space: '', Local: '' },
    XmlNs: '',
    requestId: r.payload.requestId || r.payload.context.requestId,
    status: 'SUCCESS',
    code: '200',
    blockNumber: block,
    data,
  };
}
