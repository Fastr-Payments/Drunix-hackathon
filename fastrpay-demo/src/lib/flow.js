// DvP lifecycle on a tokenized bond: the six UMI-style API steps, mapped onto the
// FastrPay Coordination & Settlement Engine (CSE) state machine from engine.py.
import { BANKS, bankById, START_CASH } from './banks.js';
import { BOND2_TERMS } from './quant.js';

export const TX_TYPES = {
  SELL: { label: 'Sell', offer: 'SELL_OFFER', blurb: 'The maker sells the bond to the counterparty for wCBDC.' },
  BUY: { label: 'Buy', offer: 'BUY_ORDER', blurb: 'The maker buys the bond from the counterparty and pays wCBDC.' },
  SWAP: { label: 'Swap', offer: 'SWAP', blurb: 'Bond-for-bond exchange. The value gap settles in wCBDC.' },
  BID: { label: 'Bid', offer: 'BID', blurb: 'The maker auctions the bond. The best bid wins and settles.' },
};

export const STEPS = [
  { api: 'ReqTransact', title: 'Create transaction', path: '/ReqTransact/{txn-id}', ms: 2000 },
  { api: 'ReqIssue', title: 'Issue tokenized asset', path: '/ReqIssue/{asset-id}', ms: 2000 },
  { api: 'ReqQuery', title: 'Query asset & offer', path: '/ReqQuery/{query-id}', ms: 2000 },
  { api: 'ReqSettle', title: 'Atomic DvP settlement', path: '/ReqSettle/{settlement-id}', ms: 3000 },
  { api: 'ReqManage', title: 'Mark transaction settled', path: '/ReqManage/{txn-id}', ms: 2000 },
  { api: 'ReqQueryTxn', title: 'Verify final state', path: '/ReqQuery/{txn-id}', ms: 2000 },
];

export const ENGINE_STATES = ['INTENT_RECEIVED', 'VALIDATED', 'BATCHED', 'LEGS_RESERVED', 'COMMIT_DECIDED', 'SETTLED'];
export const BOND1 = { id: 'BOND-1', isin: 'INE-DEMO-001', desc: '8.00% 2Y corporate bond' };
export const BOND2 = { id: 'BOND-2', isin: BOND2_TERMS.isin, desc: '7.25% 3Y corporate bond' };

const fmt = (n) => Math.round(n).toLocaleString('en-US');
const hex = (rng, n) => Array.from({ length: n }, () => Math.floor(rng() * 16).toString(16)).join('');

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

/** Build the trade ticket from the user's choices and the Vasicek prices. */
export function buildTrade({ type, makerId, cptyId, units, faulty }, pricing, rng) {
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
  const notional = Math.round(unitPrice * units);
  const legs = [];
  if (type === 'SWAP') {
    const v1 = Math.round(p1 * units);
    const v2 = Math.round(p2 * units);
    legs.push({ kind: 'asset', asset: BOND1.id, units, from: maker, to: cpty, value: v1 });
    legs.push({ kind: 'asset', asset: BOND2.id, units, from: cpty, to: maker, value: v2 });
    const gap = v1 - v2;
    if (gap !== 0) legs.push({ kind: 'cash', amount: Math.abs(gap), from: gap > 0 ? cpty : maker, to: gap > 0 ? maker : cpty });
  } else {
    legs.push({ kind: 'asset', asset: BOND1.id, units, from: seller, to: buyer, value: notional });
    legs.push({ kind: 'cash', amount: notional, from: buyer, to: seller });
  }

  // BFT: every bank runs a DCE node. n=4, f=1, quorum 2f+1=3. Faulty nodes are picked
  // from banks outside the trade first.
  const outsiders = BANKS.filter((b) => b.id !== maker.id && b.id !== cpty.id);
  const insiders = BANKS.filter((b) => b.id === maker.id || b.id === cpty.id);
  const faultyNodes = [...outsiders.reverse(), ...insiders].slice(0, faulty).map((b) => b.id);
  const signers = BANKS.filter((b) => !faultyNodes.includes(b.id));
  const quorum = 3;

  const sfx = hex(rng, 6);
  const batchId = 'B-' + hex(rng, 8);
  const txnId = `TXN-${maker.short.toUpperCase()}-${type}-${sfx.slice(0, 4).toUpperCase()}`;
  const commitment = shortHash(batchId + txnId + notional) + shortHash(txnId + batchId).slice(0, 6);

  const audit = [];
  let prev = commitment;
  for (let i = 1; i < ENGINE_STATES.length; i++) {
    const h = shortHash(prev + ENGINE_STATES[i - 1] + ENGINE_STATES[i]);
    audit.push({ from: ENGINE_STATES[i - 1], to: ENGINE_STATES[i], hash: h });
    prev = h;
  }

  return {
    type, offer: TX_TYPES[type].offer, maker, cpty, seller, buyer, units, unitPrice, p1, p2, notional,
    legs, bids, faultyNodes, signers, quorum, ok: signers.length >= quorum,
    sfx, batchId, txnId, commitment, audit, expiry: 3600, settlementRef: 'STL-' + hex(rng, 8).toUpperCase(),
  };
}

/** Wallet balances after `done` completed steps. */
export function balances(trade, done) {
  const rows = Object.fromEntries(BANKS.map((b) => [b.id, { cash: START_CASH, [BOND1.id]: 0, [BOND2.id]: 0 }]));
  if (done >= 2) {
    if (trade.type === 'SWAP') {
      rows[trade.maker.id][BOND1.id] += trade.units;
      rows[trade.cpty.id][BOND2.id] += trade.units;
    } else {
      rows[trade.seller.id][BOND1.id] += trade.units;
    }
  }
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

const ctx = (contractName, org, extra = {}) => ({ isAsync: true, isUBCCompliant: true, networkId: 'drunix-demo', contractName, org, ...extra });

/** Everything the UI shows for step `i`. */
export function stepInfo(i, t, pricing) {
  const offerLower = t.offer.toLowerCase().replace('_', '-');
  const rid = (who, verb) => `${who.short.toLowerCase()}-${verb}-${offerLower}-${t.sfx}`;
  const ltvBps = pricing.risk.ltvBps;
  const assetLegs = t.legs.filter((l) => l.kind === 'asset');
  const cashLeg = t.legs.find((l) => l.kind === 'cash');
  const issuers = t.type === 'SWAP' ? [t.maker, t.cpty] : [t.seller];

  switch (i) {
    case 0:
      return {
        actor: t.maker, role: 'Maker',
        heading: `Creating a ${t.offer} on-chain`,
        desc: t.type === 'BID'
          ? `${t.maker.name} opens a sealed-bid auction for ${fmt(t.units)} ${BOND1.id}. The other banks submit signed bids; the engine keeps the best one (${t.cpty.short} at ${t.unitPrice.toFixed(3)}).`
          : `${t.maker.name} records the ${t.offer} with price, quantity, counterparty and a one-hour settlement window. Maker-checker approval publishes it.`,
        inputs: ['Transaction type & terms', 'Vasicek fair value', 'Signed intent (ed25519)'],
        outputs: [`Offer ${t.txnId}`, 'Status PUBLISHED'],
        statuses: ['MAKER_SUBMITTED', 'CHECKER_APPROVED', 'PUBLISHED'],
        request: {
          requestId: rid(t.maker, 'transact'),
          context: ctx('TransactionContract', t.maker.short),
          payload: {
            txnId: t.txnId, txnType: t.offer, maker: t.maker.short,
            counterparty: t.type === 'BID' ? 'OPEN_AUCTION' : t.cpty.short,
            assetId: BOND1.id, isin: BOND1.isin, quantity: t.units,
            unitPrice: t.type === 'BID' ? undefined : t.unitPrice,
            ...(t.type === 'SWAP' ? { receiveAssetId: BOND2.id, receiveIsin: BOND2.isin, receiveQuantity: t.units } : {}),
            ...(t.type === 'BID' ? { reservePrice: +(t.p1 - 0.5).toFixed(3), bids: t.bids.map((b) => ({ bidder: b.bank.short, price: b.price })) } : {}),
            currency: 'INR-wCBDC', settlementType: 'STT3', expirySeconds: t.expiry,
          },
        },
        logs: [
          `[chain] set_kyc(${t.maker.short})`,
          `[umi]   ReqTransact ${t.txnId} ${t.offer} -> MAKER_SUBMITTED`,
          `[umi]   ${t.txnId} -> CHECKER_APPROVED -> PUBLISHED`,
          ...(t.type === 'BID' ? t.bids.map((b, k) => `[bid]   ${b.bank.short.padEnd(5)} ${b.price.toFixed(3)}${k === 0 ? '   <- best bid' : ''}`) : []),
          `[cse]   ${t.batchId} INTENT_RECEIVED  (maker + counterparty intents signed)`,
        ],
        anim: {
          kind: 'line', nodes: [{ bank: t.maker, sub: 'Maker' }, { icon: 'fsp', label: 'FSP', sub: 'Gateway' }, { icon: 'ledger', label: 'Ledger', sub: 'Drunix' }, { icon: 'offer', label: 'Offer', sub: t.offer }],
          running: `FSP routing ${t.offer} to the ledger…`, done: `${t.offer} published ✓`,
        },
      };
    case 1:
      return {
        actor: issuers[0], role: 'Issuer',
        heading: 'Minting the tokenized bond',
        desc: t.type === 'SWAP'
          ? `${t.maker.short} mints ${fmt(t.units)} ${BOND1.id} (${BOND1.isin}) and ${t.cpty.short} mints ${fmt(t.units)} ${BOND2.id} (${BOND2.isin}). Both become ACTIVE with face value, coupon and the oracle price.`
          : `${t.seller.name} mints ${fmt(t.units)} ${BOND1.id} (${BOND1.isin}, ${BOND1.desc}) into its wallet. The risk oracle writes the Vasicek price and LTV on-chain as integers.`,
        inputs: ['Asset type & ISIN', 'Face 100, coupon, maturity', `priceE6 ${pricing.priceE6}`],
        outputs: ['On-chain asset record', 'Status ACTIVE'],
        statuses: ['ACTIVE'],
        request: {
          requestId: rid(issuers[0], 'issue'),
          context: ctx('TokenizedAssetContract', issuers[0].short),
          payload: {
            assets: (t.type === 'SWAP' ? [[BOND1, t.maker, t.p1], [BOND2, t.cpty, t.p2]] : [[BOND1, t.seller, t.p1]]).map(([b, owner, px]) => ({
              assetId: b.id, isin: b.isin, description: b.desc, owner: owner.short, quantity: t.units, faceValue: 100, priceE6: Math.round(px * 1e6),
            })),
            ltvBps, rating: 'AA (demo)', status: 'ACTIVE',
          },
        },
        logs: [
          `[chain] list_asset(${BOND1.isin}, ${ltvBps})`,
          ...issuers.map((b, k) => `[chain] mint(${k ? BOND2.id : BOND1.id}, ${k ? BOND2.isin : BOND1.isin}, ${b.short}, ${t.units})`),
          `[chain] update_risk(${BOND1.isin}, ${ltvBps}, ${pricing.priceE6})`,
        ],
        anim: {
          kind: 'line', nodes: [{ bank: issuers[0], sub: 'Issuer' }, { icon: 'fsp', label: 'FSP', sub: 'Gateway' }, { icon: 'ledger', label: 'Ledger', sub: 'Drunix' }, { icon: 'token', label: 'Token', sub: t.type === 'SWAP' ? 'BOND-1 · BOND-2' : BOND1.id }, { icon: 'wallet', label: `${issuers[0].short} wallet`, sub: 'Owner' }],
          running: `Assigning ${BOND1.id} to the ${issuers[0].short} wallet…`, done: `${fmt(t.units)} ${t.type === 'SWAP' ? 'units of each bond' : BOND1.id} ACTIVE ✓`,
        },
      };
    case 2:
      return {
        actor: t.cpty, role: 'Counterparty',
        heading: 'Querying asset & transaction state',
        desc: `${t.cpty.name} reads the bond and the offer from the ledger (read-only), then the CSE validates both signed intents: signatures, KYC, ownership, matching terms and available wCBDC.`,
        inputs: ['Asset ID', 'Transaction ID'],
        outputs: ['Current asset state', 'Intents VALIDATED'],
        statuses: ['ACTIVE', 'PUBLISHED'],
        request: {
          requestId: rid(t.cpty, 'query'),
          context: ctx('TokenizedAssetContract', t.cpty.short),
          payload: { queryType: 'ASSET_AND_TXN', assetId: BOND1.id, txnId: t.txnId },
        },
        logs: [
          `[chain] set_kyc(${t.cpty.short})`,
          `[query] ${BOND1.id} owner=${(t.type === 'SWAP' ? t.maker : t.seller).short} qty=${t.units} status=ACTIVE priceE6=${pricing.priceE6}`,
          `[query] ${t.txnId} status=PUBLISHED`,
          `[cse]   checks: signatures ok · KYC ok · terms match · funds ok`,
          `audit:  INTENT_RECEIVED -> VALIDATED   hash ${t.audit[0].hash}`,
        ],
        anim: {
          kind: 'round', nodes: [{ bank: t.cpty, sub: 'Counterparty' }, { icon: 'fsp', label: 'FSP', sub: 'Gateway' }, { icon: 'ledger', label: 'Ledger', sub: 'Read-only' }],
          running: 'Ledger reading asset & transaction state…', done: 'Asset ACTIVE · offer PUBLISHED · intents VALIDATED ✓',
        },
      };
    case 3: {
      const signerNames = t.signers.map((b) => b.short);
      const failLogs = [
        `[bft]   commitment ${t.commitment}`,
        `[bft]   signatures ${t.signers.length}/4 from [${signerNames.join(', ')}] < quorum ${t.quorum}`,
        `audit:  VALIDATED -> REJECTED   reason="no BFT quorum"`,
        `[cse]   nothing locked, nothing debited. Both legs stay with their owners.`,
      ];
      const okLogs = [
        `[bft]   commitment ${t.commitment}`,
        `[bft]   signers [${signerNames.join(', ')}]  ${t.signers.length}/4 >= 2f+1 = ${t.quorum}${t.faultyNodes.length ? `   (${t.faultyNodes.join(', ')} silent)` : ''}`,
        `audit:  VALIDATED -> BATCHED   hash ${t.audit[1].hash}`,
        ...assetLegs.map((l) => `[chain] lock_asset(${t.batchId}, ${l.asset}, +${t.expiry}s)`),
        ...(cashLeg ? [`[wcbdc] earmark(${t.batchId}, ${cashLeg.from.short}, ${cashLeg.amount})`] : []),
        `audit:  BATCHED -> LEGS_RESERVED   hash ${t.audit[2].hash}`,
        `audit:  LEGS_RESERVED -> COMMIT_DECIDED   hash ${t.audit[3].hash}`,
        ...(cashLeg ? [`[wcbdc] debit(${t.batchId}, ${cashLeg.from.short} -> ${cashLeg.to.short}, ${cashLeg.amount})  SI13`] : []),
        ...assetLegs.map((l) => `[chain] settle_leg(${t.batchId}, ${l.asset}, ${l.to.short})  SILT`),
        `audit:  COMMIT_DECIDED -> SETTLED   hash ${t.audit[4].hash}`,
      ];
      return {
        actor: { short: 'CSE', name: 'FastrPay CSE', color: '#14f195' }, role: 'Settlement engine',
        heading: 'Executing atomic DvP (STT3)',
        desc: t.type === 'SWAP'
          ? `The CSE batches both intents. Once ${t.quorum} of 4 bank validators sign, it locks both bonds${cashLeg ? ' and earmarks the cash gap' : ''}, then swaps everything in one atomic step.`
          : `The CSE batches both intents. Once ${t.quorum} of 4 bank validators sign, it locks ${fmt(t.units)} ${BOND1.id} and earmarks ₹${fmt(t.notional)} wCBDC, then exchanges both legs together. Both legs settle, or neither does.`,
        inputs: ['SILT token-transfer instruction', 'SI13 wCBDC payment instruction', 'BFT commitment + signatures'],
        outputs: t.ok ? ['Settlement record on-chain', 'Both legs TRANSFERRED'] : ['Batch REJECTED', 'Locks released, nothing moved'],
        statuses: t.ok ? ['INITIATED', 'IN_PROGRESS', 'SETTLED'] : ['INITIATED', 'FAILED'],
        request: {
          requestId: `cse-settle-${offerLower}-${t.sfx}`,
          context: ctx('InterLedgerContract', 'CSE', { action: 'STT3' }),
          payload: {
            batchId: t.batchId, txnId: t.txnId,
            instructions: t.legs.map((l) => l.kind === 'asset'
              ? { type: 'SILT', assetId: l.asset, quantity: l.units, from: l.from.short, to: l.to.short }
              : { type: 'SI13', currency: 'INR-wCBDC', amount: l.amount, from: l.from.short, to: l.to.short }),
            proof: { commitment: t.commitment, signers: signerNames, quorum: t.quorum },
          },
        },
        logs: t.ok ? okLogs : failLogs,
        anim: { kind: 'dvp' },
      };
    }
    case 4:
      return {
        actor: t.maker, role: 'Maker',
        heading: 'Updating the transaction to SETTLED',
        desc: `${t.maker.name} closes ${t.txnId}: status SETTLED, with the settlement reference, payment details and the new owner recorded on-chain.`,
        inputs: ['Transaction ID', 'Settlement reference'],
        outputs: ['Updated transaction record', 'Status SETTLED'],
        statuses: ['SETTLED'],
        request: {
          requestId: rid(t.maker, 'manage'),
          context: ctx('TransactionContract', t.maker.short),
          payload: { txnId: t.txnId, status: 'SETTLED', settlementRef: t.settlementRef, batchId: t.batchId, newOwners: Object.fromEntries(assetLegs.map((l) => [l.asset, l.to.short])) },
        },
        logs: [`[umi]   ReqManage ${t.txnId} PUBLISHED -> SETTLED  ref ${t.settlementRef}`],
        anim: {
          kind: 'line', nodes: [{ bank: t.maker, sub: 'Maker' }, { icon: 'fsp', label: 'FSP', sub: 'Gateway' }, { icon: 'ledger', label: 'Ledger', sub: 'Drunix' }, { icon: 'txn', label: 'TXN', sub: t.txnId.split('-').slice(0, 2).join('-') }, { icon: 'closed', label: 'Closed', sub: 'Lifecycle end' }],
          running: 'Ledger updating transaction record…', done: 'Transaction SETTLED ✓',
        },
      };
    default:
      return {
        actor: t.cpty, role: 'Counterparty',
        heading: 'Verifying final transaction state',
        desc: `${t.cpty.name} queries ${t.txnId} to confirm the SETTLED state, then the engine replays the audit hash chain and reconciles both ledgers.`,
        inputs: ['Transaction ID'],
        outputs: ['Current transaction state', 'Reconciliation report'],
        statuses: ['SETTLED'],
        request: {
          requestId: rid(t.cpty, 'query-txn'),
          context: ctx('TransactionContract', t.cpty.short),
          payload: { queryType: 'TXN', txnId: t.txnId },
        },
        logs: [
          `[query] ${t.txnId} status=SETTLED ref=${t.settlementRef}`,
          `audit chain verifies: True   reconciliation: {'settled': 1, 'matched': 1, 'rate': 1.0, 'orphans': []}`,
        ],
        anim: {
          kind: 'round', nodes: [{ bank: t.cpty, sub: 'Counterparty' }, { icon: 'fsp', label: 'FSP', sub: 'Gateway' }, { icon: 'ledger', label: 'Ledger', sub: 'Read-only' }],
          running: 'Ledger looking up transaction record…', done: 'Transaction verified · lifecycle complete ✓',
        },
      };
  }
}
