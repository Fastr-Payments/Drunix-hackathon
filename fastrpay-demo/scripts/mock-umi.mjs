// Local stand-in for the UMI sandbox, for rehearsals or when the sandbox is down.
//   npm run mock:umi            -> http://localhost:5050/umi/v1/{org}/{Endpoint}/{id}
// Then start the app with UMI_BASE_URL=http://localhost:5050/umi/v1 (see .env.example).
// Responses mimic the sandbox envelope seen in the playground recording.
import http from 'node:http';

const PORT = Number(process.env.MOCK_UMI_PORT) || 5050;
const state = { assets: new Map(), txns: new Map(), settlements: new Map() };
let block = 2041;

const envelope = (requestId, data, message = 'OK') => ({
  XMLName: { Space: '', Local: '' },
  XmlNs: '',
  requestId,
  status: 'SUCCESS',
  code: '200',
  message,
  blockNumber: ++block,
  timestamp: new Date().toISOString(),
  data,
});
const error = (requestId, code, message) => ({ XMLName: { Space: '', Local: '' }, XmlNs: '', requestId, status: 'FAILURE', code: String(code), message });

function handle(org, endpoint, id, query, body) {
  const ctx = body?.context || {};
  const p = body?.payload || {};
  const rid = body?.requestId || ctx.requestId || '';
  switch (endpoint) {
    case 'ReqTransact': {
      const txn = { id, org, action: query.action, assetType: query.type, ...p, status: 'PUBLISHED', history: ['MAKER_SUBMITTED', 'CHECKER_APPROVED', 'PUBLISHED'] };
      state.txns.set(id, txn);
      return [200, envelope(rid, txn, `${p.txnType || 'transaction'} published`)];
    }
    case 'ReqIssue': {
      const asset = { id, org, ...p, status: 'ACTIVE' };
      state.assets.set(id, asset);
      return [200, envelope(rid, asset, 'asset issued')];
    }
    case 'ReqSettle': {
      const txn = state.txns.get(p.txnId);
      if (!txn) return [404, error(rid, 404, `unknown txnId ${p.txnId}`)];
      const s = { id, org, action: ctx.action, ...p, status: 'SETTLED', legs: (p.instructions || []).map((i) => ({ ...i, status: 'TRANSFERRED' })) };
      state.settlements.set(id, s);
      for (const ins of p.instructions || []) {
        const a = state.assets.get(ins.assetId);
        if (a && ins.type === 'SILT') a.owner = ins.to;
      }
      return [200, envelope(rid, s, 'DvP settled (STT3)')];
    }
    case 'ReqManage': {
      const txn = state.txns.get(id);
      if (!txn) return [404, error(rid, 404, `unknown txn ${id}`)];
      Object.assign(txn, p, { status: p.status || txn.status });
      txn.history.push(txn.status);
      return [200, envelope(rid, txn, `transaction ${txn.status}`)];
    }
    case 'ReqQuery': {
      const found = state.txns.get(id) || state.assets.get(id) || state.settlements.get(id);
      if (!found) return [404, error(rid, 404, `not found: ${id}`)];
      return [200, envelope(rid, found, 'query ok')];
    }
    default:
      return [404, error(rid, 404, 'unknown endpoint')];
  }
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const parts = url.pathname.split('/').filter(Boolean); // umi v1 org Endpoint id
  const send = (code, json) => {
    res.writeHead(code, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(json));
  };
  if (parts[0] !== 'umi' || parts[1] !== 'v1' || !parts[2]) return send(404, { error: 'not found' });
  if (req.method === 'GET' && parts.length === 3) return send(200, { service: 'mock-umi', org: parts[2] });
  if (req.method !== 'POST' || parts.length !== 5) return send(405, { error: 'POST /umi/v1/{org}/{Endpoint}/{id}' });
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    let body = {};
    try { body = JSON.parse(raw || '{}'); } catch { return send(400, { error: 'bad json' }); }
    const [code, json] = handle(parts[2], parts[3], decodeURIComponent(parts[4]), Object.fromEntries(url.searchParams), body);
    console.log(`${new Date().toISOString().slice(11, 19)}  ${parts[2]} ${parts[3]} ${parts[4]} -> ${code}`);
    setTimeout(() => send(code, json), 400 + Math.random() * 900); // feel like a network call
  });
}).listen(PORT, () => console.log(`mock UMI listening on http://localhost:${PORT}/umi/v1`));
