// Sanity check: default parameters must reproduce the recorded engine run.
import { DEFAULT_PARAMS, computeAll, monteCarloZCB } from '../src/lib/quant.js';

const r = computeAll(DEFAULT_PARAMS);
const checks = [
  ['filtered quotes', r.kal.rows.map((x) => x.est.toFixed(4)).join(' '), '7.1000 7.1199 7.1199'],
  ['r0 %', r.kal.r0.toFixed(4), '7.1199'],
  ['one-step mean %', (r.step.mean * 100).toFixed(4), '7.1085'],
  ['one-step sd %', (r.step.sd * 100).toFixed(4), '0.5712'],
  ['shock Z=-1 %', ((r.step.mean - r.step.sd) * 100).toFixed(4), '6.5373'],
  ['shock Z=+1 %', ((r.step.mean + r.step.sd) * 100).toFixed(4), '7.6797'],
  ['P(0,2y)', r.zcb2.toFixed(5), '0.86802'],
  ['df year 1', r.bond.rows[0].df.toFixed(5), '0.91762'],
  ['df year 2', r.bond.rows[1].df.toFixed(5), '0.84237'],
  ['pv year 2', r.bond.rows[1].pv.toFixed(3), '90.975'],
  ['bond price', r.bond.price.toFixed(3), '98.316'],
  ['priceE6', String(r.priceE6), '98316444'],
  ['ltvBps', String(r.risk.ltvBps), '8500'],
  ['borrow', String(r.coll.borrow), '41784'],
  ['router split', r.coll.fills.map((f) => `${f.id}:${f.amount}`).join(' '), 'Venue_C:30000 Venue_A:11784'],
  ['borrow rate %', r.coll.rate.toFixed(2), '9.00'],
];
const t0 = performance.now();
const mc = monteCarloZCB({ r0: r.r0, a: 0.4, b: 0.07, sigma: 0.012 });
console.log(`MC 100k paths = ${mc.toFixed(5)} (recorded 0.86804) in ${(performance.now() - t0).toFixed(0)} ms`);
console.log(`bond 2 price = ${r.bond2.price.toFixed(3)}`);
let fail = 0;
for (const [name, got, want] of checks) {
  const ok = got === want;
  if (!ok) fail++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name.padEnd(16)} got ${got}  want ${want}`);
}
process.exit(fail ? 1 : 0);
