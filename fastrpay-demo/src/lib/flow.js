// DvP lifecycle on a tokenized bond, in the vocabulary of the FastrPay workflow diagrams:
//   Participants (Buyer / Seller / Regulator) -> Marketplace / UMI -> FastrPay CSE / DCE
//   -> Drunix (asset leg) + wCBDC Platform (cash leg) -> Settlement.
// The six steps are the UMI API calls (src/umi/requests.js). Step 4 runs the CSE batch
// lifecycle from engine.py / the state-machine diagram.
import { BANKS, bankById, START_CASH } from './banks.js';
import { BOND2_TERMS, DEFAULT_PARAMS } from './quant.js';
import { umiRequests } from '../umi/requests.js';

export const TX_TYPES = {
  SELL: { label: 'Sell', offer: 'SELL_OFFER', action: 'OFFER', blurb: 'The maker (seller) offers the bond; the counterparty (buyer) pays in wCBDC.' },
  BUY: { label: 'Buy', offer: 'BUY_ORDER', action: 'BUY', blurb: 'The maker (buyer) orders the bond; the counterparty (seller) delivers it.' },
  SWAP: { label: 'Swap', offer: 'SWAP', action: 'SWAP', blurb: 'Bond-for-bond exchange. The value gap settles in wCBDC.' },
  BID: { label: 'Bid', offer: 'BID', action: 'BID', blurb: 'The maker (seller) auctions the bond. The best bid wins and settles.' },
};

export const SCENARIOS = {
  settle: { label: 'Settles', faulty: 1, blurb: 'One DCE node is silent; 3 of 4 is still a quorum. Both legs settle.' },
  quorum: { label: 'Quorum lost', faulty: 2, blurb: 'Two DCE nodes are silent. The CSE rejects the batch before locking anything.' },
  expiry: { label: 'Lock expires', faulty: 1, blurb: 'Legs are reserved, then the lock expires before the commit decision: ReleaseLock + ReleaseEarmark.' },
};

export const STEPS = [
  { api: 'ReqTransact', title: 'Create transaction', ms: 2000 },
  { api: 'ReqIssue', title: 'Issue tokenized asset', ms: 2000 },
  { api: 'ReqQuery', title: 'Query asset & offer', ms: 2000 },
  { api: 'ReqSettle', title: 'Atomic DvP via CSE', ms: 3200 },
  { api: 'ReqManage', title: 'Mark transaction settled', ms: 2000 },
  { api: 'ReqQueryTxn', title: 'Verify final state', ms: 2000 },
];

export const ENGINE_STATES = ['INTENT_RECEIVED', 'VALIDATED', 'BATCHED', 'LEGS_RESERVED', 'COMMIT_DECIDED', 'SETTLED'];
const PATHS = {
  settled: ENGINE_STATES,
  rejected: ['INTENT_RECEIVED', 'VALIDATED', 'REJECTED'],
  aborted: ['INTENT_RECEIVED', 'VALIDATED', 'BATCHED', 'LEGS_RESERVED', 'ABORTING', 'RELEASED'],
};

export const CSE = { id: 'CSE', short: 'CSE', name: 'FastrPay CSE / DCE', color: '#14f195' };

const fmt = (n) => Math.round(n).toLocaleString('en-US');
const rand = (rng, n, chars = '0123456789abcdefghijklmnopqrstuvwxyz') => Array.from({ length: n }, () => chars[Math.floor(rng() * chars.length)]).join('');

/** cyrb53-style string hash -> 10 hex chars (display-only audit hash). */
export function shortHash(str) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return ((h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0')).slice(0, 10);
}

/** Build the trade from the user's choices and the Vasicek prices. */
export function buildTrade({ type, makerId, cptyId, units, scenario }, pricing, rng) {
  const maker = bankById(makerId);
  const p1 = +pricing.bond.price.toFixed(3);
  const p2 = +pricing.bond2.price.toFixed(3);
  let cpty = bankById(cptyId);
  let unitPrice = p1;
  let bids = null;

  if (type === 'BID') {
    const offsets = [-0.184, -0.061, -0.243];
    bids = BANKS.filter((b) => b.id !== maker.id)
      .map((bank, i) => ({ bank, price: +(p1 + offsets[i]).toFixed(3) }))
      .sort((x, y) => y.price - x.price);
    cpty = bids[0].bank;
    unitPrice = bids[0].price;
  }

  const seller = type === 'BUY' ? cpty : maker;
  const buyer = type === 'BUY' ? maker : cpty;
  const year = new Date().getFullYear();
  const runId = rand(rng, 8);
  const seq = `${year}-FLOW-${runId}`;

  // T2BOND assets, named {TYPE}-{ORG}-{YEAR}-{SEQ}
  const assets = [{
    key: 'A', id: `T2BOND-${seller.id}-${seq}`, isin: 'INE-DEMO-001', desc: '8.00% 2Y corporate bond', label: 'T2BOND 8% 2Y',
    coupon: DEFAULT_PARAMS.coupon, years: DEFAULT_PARAMS.years, price: p1, issuer: type === 'SWAP' ? maker : seller,
  }];
  if (type === 'SWAP') {
    assets.push({
      key: 'B', id: `T2BOND-${cpty.id}-${seq}`, isin: BOND2_TERMS.isin, desc: '7.25% 3Y corporate bond', label: 'T2BOND 7.25% 3Y',
      coupon: BOND2_TERMS.coupon, years: BOND2_TERMS.years, price: p2, issuer: cpty,
    });
  }

  const notional = Math.round(unitPrice * units);
  const legs = [];
  if (type === 'SWAP') {
    const v1 = Math.round(p1 * units);
    const v2 = Math.round(p2 * units);
    legs.push({ kind: 'asset', asset: 'A', assetId: assets[0].id, label: assets[0].label, units, from: maker, to: cpty, value: v1 });
    legs.push({ kind: 'asset', asset: 'B', assetId: assets[1].id, label: assets[1].label, units, from: cpty, to: maker, value: v2 });
    const gap = v1 - v2;
    if (gap !== 0) legs.push({ kind: 'cash', amount: Math.abs(gap), from: gap > 0 ? cpty : maker, to: gap > 0 ? maker : cpty });
  } else {
    legs.push({ kind: 'asset', asset: 'A', assetId: assets[0].id, label: assets[0].label, units, from: seller, to: buyer, value: notional });
    legs.push({ kind: 'cash', amount: notional, from: buyer, to: seller });
  }

  // BFT batch consensus: every bank runs a permissioned DCE node. n=4, f=1, quorum 2f+1=3.
  // Silent nodes are taken from banks outside the trade first.
  const faulty = SCENARIOS[scenario].faulty;
  const outsiders = BANKS.filter((b) => b.id !== maker.id && b.id !== cpty.id);
  const insiders = BANKS.filter((b) => b.id === maker.id || b.id === cpty.id);
  const faultyNodes = [...outsiders.reverse(), ...insiders].slice(0, faulty).map((b) => b.id);
  const signers = BANKS.filter((b) => !faultyNodes.includes(b.id));
  const quorum = 3;
  const outcome = signers.length < quorum ? 'rejected' : scenario === 'expiry' ? 'aborted' : 'settled';

  const batchId = 'B-' + rand(rng, 8, '0123456789abcdef');
  const txnId = `TXN-${TX_TYPES[type].action}-${maker.id}-${seq}`;
  const settlementId = `SETTLE-T2BOND-${seq}`;
  const commitment = shortHash(batchId + txnId + notional) + shortHash(txnId + batchId).slice(0, 6);

  const states = PATHS[outcome];
  const audit = [];
  let prev = commitment;
  for (let i = 1; i < states.length; i++) {
    const h = shortHash(prev + states[i - 1] + states[i]);
    audit.push({ from: states[i - 1], to: states[i], hash: h });
    prev = h;
  }

  // Sandbox orgs: the maker's institution is org1, the counterparty's is org2.
  const orgs = { maker: 'org1', cpty: 'org2' };
  const orgOf = (bank) => (bank.id === maker.id ? orgs.maker : orgs.cpty);

  return {
    type, offer: TX_TYPES[type].offer, scenario, outcome, ok: outcome === 'settled',
    maker, cpty, seller, buyer, units, unitPrice, p1, p2, notional, legs, assets, bids,
    faultyNodes, signers, quorum, audit, batchId, txnId, settlementId, commitment,
    proofRef: 'PRF-' + commitment.slice(0, 8).toUpperCase(), runId, year, expiry: 3600, orgs, orgOf,
  };
}

/** Wallet balances after `done` completed steps. */
export function balances(trade, done) {
  const rows = Object.fromEntries(BANKS.map((b) => [b.id, { cash: START_CASH, A: 0, B: 0 }]));
  if (done >= 2) for (const a of trade.assets) rows[a.issuer.id][a.key] += trade.units;
  if (done >= 4 && trade.ok) {
    for (const leg of trade.legs) {
      if (leg.kind === 'asset') {
        rows[leg.from.id][leg.asset] -= leg.units;
        rows[leg.to.id][leg.asset] += leg.units;
      } else {
        rows[leg.from.id].cash -= leg.amount;
        rows[leg.to.id].cash += leg.amount;
      }
    }
  }
  return rows;
}

const roleOf = (t, bank) => (t.type === 'SWAP' ? '' : bank.id === t.seller.id ? ' · Seller' : ' · Buyer');
const N = {
  umi: { icon: 'umi', label: 'UMI', sub: 'Marketplace' },
  cse: { icon: 'cse', label: 'CSE', sub: 'FastrPay CSE / DCE' },
  drunix: { icon: 'ledger', label: 'Drunix', sub: 'Asset ledger' },
  drunixRO: { icon: 'ledger', label: 'Drunix', sub: 'Read-only' },
};

/** Everything the UI shows for step i. */
export function stepInfo(i, t, pricing) {
  const ltvBps = pricing.risk.ltvBps;
  const assetLegs = t.legs.filter((l) => l.kind === 'asset');
  const cashLeg = t.legs.find((l) => l.kind === 'cash');
  const requests = umiRequests(i, t, pricing);
  const notSent = (why) => ({ requests: [], skipReason: why });

  switch (i) {
    case 0:
      return {
        requests, actor: t.maker, role: `Maker${roleOf(t, t.maker)}`,
        heading: `Creating a ${t.offer} on the Marketplace / UMI`,
        desc: t.type === 'BID'
          ? `${t.maker.name} opens an auction for ${fmt(t.units)} T2BOND. The other banks submit signed intents (bids); the CSE's Intent & Constraint Engine keeps the best one (${t.cpty.short} at ${t.unitPrice.toFixed(3)}).`
          : `${t.maker.name} records the ${t.offer} with price, quantity, counterparty and a one-hour expiry. Maker-checker approval publishes it, and both parties' signed intents go to the FastrPay CSE.`,
        inputs: ['Trade request / checkout', 'Vasicek fair value', 'Signed intents (ed25519)'],
        outputs: ['Offer published on UMI', 'CSE: INTENT_RECEIVED'],
        statuses: ['MAKER_SUBMITTED', 'CHECKER_APPROVED', 'PUBLISHED'],
        logs: [
          `[umi]     KYC / risk approval: ${t.maker.short} ✓`,
          `[umi]     ReqTransact ${t.txnId} ${t.offer}: MAKER_SUBMITTED → CHECKER_APPROVED → PUBLISHED`,
          ...(t.type === 'BID' ? t.bids.map((b, k) => `[umi]     bid  ${b.bank.short.padEnd(5)} ${b.price.toFixed(3)}${k === 0 ? '   ← best bid' : ''}`) : []),
          `[cse]     Intent & Constraint Engine: buyer + seller signed intents received`,
          `audit:    → INTENT_RECEIVED`,
        ],
        anim: {
          kind: 'line', nodes: [{ bank: t.maker, sub: `Maker${roleOf(t, t.maker)}` }, N.umi, N.cse, { icon: 'offer', label: 'Offer', sub: t.offer }],
          running: `UMI routing ${t.offer} → CSE intents…`, done: `${t.offer} published ✓`,
        },
      };
    case 1:
      return {
        requests, actor: t.assets[0].issuer, role: 'Seller · Issuer',
        heading: 'Issuing the T2BOND token on Drunix',
        desc: t.type === 'SWAP'
          ? `${t.maker.short} issues ${t.assets[0].id} and ${t.cpty.short} issues ${t.assets[1].id}. Both become ACTIVE on Drunix with face value, coupon and the oracle price.`
          : `${t.seller.name} (issuer) mints ${fmt(t.units)} units of ${t.assets[0].id} (${t.assets[0].isin}, ${t.assets[0].desc}) on Drunix. The risk oracle writes the Vasicek price and LTV as integers.`,
        inputs: ['Asset type T2BOND + ID', 'Face 100, coupon, maturity', `priceE6 ${pricing.priceE6} · ltvBps ${ltvBps}`],
        outputs: ['On-chain asset record (Drunix)', 'Status ACTIVE'],
        statuses: ['ACTIVE'],
        logs: [
          ...t.assets.map((a) => `[drunix]  AssetToken mint ${a.id} → ${a.issuer.short} ×${t.units}`),
          `[drunix]  oracle update_risk(${t.assets[0].isin}, ltvBps=${ltvBps}, priceE6=${pricing.priceE6})`,
        ],
        anim: {
          kind: 'line', nodes: [{ bank: t.assets[0].issuer, sub: 'Seller · Issuer' }, N.umi, N.drunix, { icon: 'token', label: 'Token', sub: 'T2BOND' }, { icon: 'wallet', label: `${t.assets[0].issuer.short} wallet`, sub: 'Owner' }],
          running: `Minting T2BOND to the ${t.assets[0].issuer.short} wallet…`, done: `${fmt(t.units)} T2BOND ACTIVE ✓`,
        },
      };
    case 2:
      return {
        requests, actor: t.cpty, role: `Counterparty${roleOf(t, t.cpty)}`,
        heading: 'Connect & verify: query asset and offer',
        desc: `${t.cpty.name} reads the T2BOND asset and the offer from Drunix through UMI (read-only). The CSE's Intent & Constraint Engine then validates both intents: signatures, KYC, ownership, matching terms and available wCBDC.`,
        inputs: ['Asset ID', 'Transaction ID'],
        outputs: ['Current asset + offer state', 'CSE: VALIDATED'],
        statuses: ['ACTIVE', 'PUBLISHED'],
        logs: [
          `[umi]     KYC / risk approval: ${t.cpty.short} ✓`,
          `[drunix]  query ${t.assets[0].id} owner=${t.assets[0].issuer.short} status=ACTIVE`,
          `[drunix]  query ${t.txnId} status=PUBLISHED`,
          `[cse]     validate(): signatures ✓ · KYC ✓ · constraints ✓ · funds ✓`,
          `audit:    INTENT_RECEIVED → VALIDATED   hash ${t.audit[0].hash}`,
        ],
        anim: {
          kind: 'round', nodes: [{ bank: t.cpty, sub: `Counterparty${roleOf(t, t.cpty)}` }, N.umi, N.drunixRO],
          running: 'Drunix reading asset & transaction state…', done: 'Asset ACTIVE · offer PUBLISHED · CSE VALIDATED ✓',
        },
      };
    case 3: {
      const dce = t.signers.map((b) => `DCE-${b.short}`).join(', ');
      const silent = t.faultyNodes.map((id) => `DCE-${bankById(id).short}`).join(', ');
      const consensus = `[dce]     BFT batch consensus: ${t.signers.length}/4 signed [${dce}]${silent ? `, silent [${silent}]` : ''} · quorum ${t.quorum}`;
      const reserve = () => [
        `audit:    VALIDATED → BATCHED   hash ${t.audit[1].hash}`,
        ...(cashLeg ? [`[cse→wcbdc]  Earmark(${t.batchId}, ₹${fmt(cashLeg.amount)})`, `[wcbdc]   Earmark ACK`] : []),
        ...assetLegs.map((l) => `[cse→drunix] LockAsset(${t.batchId}, ${l.assetId}, expiry +${t.expiry}s)`),
        `[drunix]  Commit event: LOCKED`,
        `audit:    BATCHED → LEGS_RESERVED   hash ${t.audit[2].hash}`,
      ];
      const logs = {
        rejected: () => [
          `[cse]     batch ${t.batchId} commitment ${t.commitment}`,
          consensus.replace(' · quorum', ' < quorum'),
          `audit:    VALIDATED → REJECTED   hash ${t.audit[1].hash}   reason="no BFT quorum"`,
          `[cse]     nothing locked on Drunix, nothing earmarked on wCBDC. ReqSettle not sent.`,
        ],
        aborted: () => [
          `[cse]     batch ${t.batchId} commitment ${t.commitment}`,
          consensus,
          ...reserve(),
          `[cse]     expiry reached before commit decision`,
          `audit:    LEGS_RESERVED → ABORTING   hash ${t.audit[3].hash}`,
          ...assetLegs.map((l) => `[cse→drunix] ReleaseLock(${t.batchId}) ${l.assetId}: owner unchanged`),
          ...(cashLeg ? [`[cse→wcbdc]  ReleaseEarmark(${t.batchId}): earmark released`] : []),
          `audit:    ABORTING → RELEASED   hash ${t.audit[4].hash}   batch → ABORTED. ReqSettle not sent.`,
        ],
        settled: () => [
          `[cse]     batch ${t.batchId} commitment ${t.commitment}`,
          consensus,
          ...reserve(),
          `[cse]     Proof Service: commit decision + proof (threshold signature ${t.signers.length}/4)`,
          `audit:    LEGS_RESERVED → COMMIT_DECIDED   hash ${t.audit[3].hash}`,
          `[cse]     Adapter Hub → UMI ReqSettle ${t.settlementId} (STT3)`,
          ...(cashLeg ? [`[cse→wcbdc]  Debit(${t.batchId}, proof)  SI13 ${cashLeg.from.short} → ${cashLeg.to.short} ₹${fmt(cashLeg.amount)}`] : []),
          ...assetLegs.map((l) => `[cse→drunix] SettleLeg(proof) → verify, transfer ${l.assetId} → ${l.to.short}  SILT`),
          ...(cashLeg ? ['[wcbdc]   Debit receipt'] : []),
          `[drunix]  Commit event: TRANSFERRED`,
          `audit:    COMMIT_DECIDED → SETTLED   hash ${t.audit[4].hash}`,
          `[cse→umi] SETTLED + proof ref ${t.proofRef}`,
        ],
      }[t.outcome]();
      return {
        ...(t.ok ? { requests } : notSent(t.outcome === 'rejected'
          ? 'Not sent: the CSE rejected the batch (no BFT quorum), so no settlement is instructed.'
          : 'Not sent: the lock expired before the commit decision, so the CSE released both legs instead.')),
        actor: CSE, role: 'FastrPay CSE / DCE',
        heading: 'Atomic DvP: CSE batch → Drunix + wCBDC (STT3)',
        desc: t.outcome === 'settled'
          ? `The CSE builds a batch commitment and ${t.quorum} of 4 DCE nodes sign it. It earmarks the cash on the wCBDC Platform and locks the T2BOND on Drunix, decides the commit with a proof, then instructs Debit + SettleLeg together through UMI ReqSettle. Both legs settle, or neither does.`
          : t.outcome === 'rejected'
            ? 'Only 2 of 4 DCE nodes sign, below the BFT quorum of 3. The CSE rejects the batch before reserving anything.'
            : 'The legs are reserved (Earmark ACK + Commit event: LOCKED), but the expiry passes before the commit decision. The CSE aborts and sends ReleaseLock + ReleaseEarmark.',
        inputs: ['Batch commitment + DCE signatures', 'SILT token instruction (Drunix)', 'SI13 payment instruction (wCBDC)'],
        outputs: t.outcome === 'settled' ? ['Both legs final, proof anchored', 'CSE: SETTLED'] : t.outcome === 'rejected' ? ['Batch REJECTED', 'Nothing reserved'] : ['Batch ABORTED → RELEASED', 'Lock + earmark released'],
        statuses: t.outcome === 'settled' ? ['INITIATED', 'IN_PROGRESS', 'SETTLED'] : ['INITIATED', 'FAILED'],
        logs,
        anim: { kind: 'dvp' },
      };
    }
    case 4:
      return {
        requests, actor: t.maker, role: `Maker${roleOf(t, t.maker)}`,
        heading: 'Trade management: transaction SETTLED',
        desc: `${t.maker.name} closes ${t.txnId} on UMI: status SETTLED, with settlement ID ${t.settlementId}, proof ref ${t.proofRef} and the new owner. The trade-history indexer picks it up from Drunix.`,
        inputs: ['Transaction ID', 'Settlement ID + proof ref'],
        outputs: ['Updated transaction record', 'Status SETTLED'],
        statuses: ['SETTLED'],
        logs: [`[umi]     ReqManage ${t.txnId}: PUBLISHED → SETTLED  settlement ${t.settlementId}  proof ${t.proofRef}`],
        anim: {
          kind: 'line', nodes: [{ bank: t.maker, sub: `Maker${roleOf(t, t.maker)}` }, N.umi, N.drunix, { icon: 'txn', label: 'TXN', sub: 'Trade history' }, { icon: 'closed', label: 'Closed', sub: 'Lifecycle end' }],
          running: 'Drunix updating the transaction record…', done: 'Transaction SETTLED ✓',
        },
      };
    default:
      return {
        requests, actor: t.cpty, role: `Counterparty${roleOf(t, t.cpty)}`,
        heading: 'Confirmation + proof ref: verify final state',
        desc: `${t.cpty.name} queries ${t.txnId} to confirm SETTLED. The CSE replays the audit hash chain and reconciles Drunix with the wCBDC Platform; trade and delivery confirmations go out with the proof ref.`,
        inputs: ['Transaction ID'],
        outputs: ['Current transaction state', 'Audit trail + reconciliation'],
        statuses: ['SETTLED'],
        logs: [
          `[drunix]  query ${t.txnId} status=SETTLED`,
          `[cse]     audit chain verifies: True   reconciliation: {'settled': 1, 'matched': 1, 'rate': 1.0, 'orphans': []}`,
          `[umi]     trade confirmation → ${t.buyer.short} · delivery confirmation → ${t.seller.short} · proof ${t.proofRef}`,
        ],
        anim: {
          kind: 'round', nodes: [{ bank: t.cpty, sub: `Counterparty${roleOf(t, t.cpty)}` }, N.umi, N.drunixRO],
          running: 'Drunix looking up the transaction record…', done: 'Transaction verified · lifecycle complete ✓',
        },
      };
  }
}
