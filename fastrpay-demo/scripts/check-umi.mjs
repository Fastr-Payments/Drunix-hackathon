// Sends the six UMI calls of a Sell trade (HDFC -> HSBC) through the same relay code the
// app uses, and prints each result. Target = UMI_BASE_URL (default: the nfinite sandbox).
//   npm run check:umi                                   # real sandbox
//   npm run mock:umi   +   (in another terminal)
//   UMI_BASE_URL=http://localhost:5050/umi/v1 npm run check:umi    # bash
//   $env:UMI_BASE_URL='http://localhost:5050/umi/v1'; npm run check:umi   # PowerShell
import { handleUmi, umiConfig } from '../server/umi-proxy.js';
import { DEFAULT_PARAMS, computeAll } from '../src/lib/quant.js';
import { buildTrade } from '../src/lib/flow.js';
import { umiRequests, displayPath } from '../src/umi/requests.js';

const type = process.argv[2]?.toUpperCase() || 'SELL';
const pricing = computeAll(DEFAULT_PARAMS);
const trade = buildTrade({ type, makerId: 'HDFC', cptyId: 'HSBC', units: 1000, scenario: 'settle' }, pricing, Math.random);
const cfg = umiConfig();
console.log(`UMI base: ${cfg.base}   (${type}, txn ${trade.txnId})\n`);

const health = await handleUmi({ method: 'GET', query: { op: 'health', org: 'org1' } });
console.log(`health: ${health.json.ok ? 'reachable' : 'NOT reachable'}  status=${health.json.upstreamStatus ?? '-'} ${health.json.ms ?? ''}${health.json.ms ? ' ms' : ''} ${health.json.error ?? ''}\n`);

let failures = 0;
for (let i = 0; i < 6; i++) {
  for (const r of umiRequests(i, trade, pricing)) {
    const { json } = await handleUmi({ method: 'POST', query: {}, body: { org: r.org, endpoint: r.endpoint, id: r.id, params: r.params, useCaseId: r.useCaseId, payload: r.payload } });
    if (!json.ok) failures++;
    const summary = json.ok ? `${json.upstreamStatus} ${json.data?.status ?? ''} ${json.data?.message ?? ''}` : `FAILED ${json.upstreamStatus ?? ''} ${json.error ?? JSON.stringify(json.data).slice(0, 160)}`;
    console.log(`${String(i + 1).padEnd(2)} ${r.endpoint.padEnd(12)} ${displayPath(r).padEnd(78)} ${(json.ms ?? '-') + ' ms'}  ${summary}`);
  }
}
console.log(failures ? `\n${failures} call(s) failed.` : '\nAll calls succeeded.');
process.exit(failures ? 1 : 0);
