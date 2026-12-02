// Regenerates the output of `py examples/basic_example.py` from the live pricing state.
// With default parameters it reproduces the recorded run line for line.
import { shortHash, ENGINE_STATES } from './flow.js';

const RULE = '='.repeat(78);
const n4 = (x) => x.toFixed(4);
const money = (x) => Math.round(x).toLocaleString('en-US');

/** Returns [{ text, kind }] where kind drives the colour in the terminal view. */
export function terminalLines(pr, mc, { buyer = 'HDFC', issuer = 'HSBC', faulty = 'BofA', validators = ['HDFC', 'HSBC', 'Citi', 'BofA'] } = {}) {
  const p = pr.params;
  const out = [];
  const line = (text, kind = 'out') => out.push({ text, kind });
  const step = (n, title) => {
    line('');
    line(RULE, 'rule');
    line(`STEP ${n}  ${title}`, 'step');
    line(RULE, 'rule');
  };
  const chain = (t) => line(`      [chain] ${t}`, 'chain');

  line('PS C:\\fastrpay> py examples/basic_example.py', 'prompt');

  step(0, 'Setup: identities, ledgers, chaincode bootstrap');
  chain(`set_kyc(${buyer})`);
  chain(`set_kyc(${issuer})`);
  chain('list_asset(INE-DEMO-001, 7500)');
  chain(`mint(BOND-1, INE-DEMO-001, ${issuer}, ${p.units})`);
  line(`  4 DCE nodes (${validators.join(', ')}) each hold an ed25519 key; need 2f+1 = 3 to sign (f=1).`);

  step(1, 'LiquidityKalmanFilter: noisy yield quotes -> one clean starting rate r0');
  pr.kal.rows.forEach((r) => line(`  quote ${r.quote.toFixed(2)}%  ->  filtered ${n4(r.est)}%`));
  line(`  r0 = ${n4(pr.kal.r0)}%   (gain k = P/(P+R): trusts new quotes less as certainty P shrinks)`, 'hi');

  step(2, 'Vasicek model:  dr = a(b - r)dt + sigma dW');
  line(`  a=${p.a} (pull speed)  b=${p.b}% (long-run rate)  sigma=${p.sigma} (randomness per sqrt-year)`);
  line(`  ONE step of dt=0.25y from r0=${n4(pr.kal.r0)}%:`);
  line(`     mean = r0*e^(-a*dt) + b*(1-e^(-a*dt)) = ${n4(pr.step.mean * 100)}%   (drifts toward b)`);
  line(`     sd   = sigma*sqrt((1-e^(-2a*dt))/(2a)) = ${n4(pr.step.sd * 100)}%`);
  [-1, 0, 1].forEach((z) => line(`     shock Z=${z < 0 ? '-1' : z > 0 ? '+1' : '+0'}  ->  r(0.25y) = ${n4((pr.step.mean + z * pr.step.sd) * 100)}%`));
  line(`  CHECK  Monte Carlo 100,000 paths: mean(exp(-integral r dt)) = ${mc ? mc.toFixed(5) : '…'}   vs closed form P(0,2y) = ${pr.zcb2.toFixed(5)}`, 'hi');

  step(3, 'CorporateBond.price: discount each cashflow with Vasicek zero-coupon price x credit spread');
  pr.bond.rows.forEach((r) => line(`  year ${r.t}: cashflow ${r.cf.toFixed(1).padStart(6)} x discount ${r.df.toFixed(5)} = ${r.pv.toFixed(3).padStart(7)}`));
  line(`  bond price = ${pr.bond.price.toFixed(3)}   (function says ${pr.bond.price.toFixed(3)})   -> ${p.units} units = INR ${money(pr.bond.price * p.units)}`, 'hi');

  step(4, 'risk_metrics + dynamic_ltv + oracle.push_risk  (writes integers to the chain)');
  chain(`update_risk(INE-DEMO-001, ${pr.risk.ltvBps}, ${pr.priceE6})`);
  line(`  10-day horizon: VaR99=${p.var99.toFixed(2)}%  ES99=${p.es99.toFixed(2)}%  ->  LTV = 1-(${p.haircut}%+${p.esMult}xES) = ${(pr.risk.ltv * 100).toFixed(1)}%`);
  line(`  on-chain fixed point: priceE6=${pr.priceE6}  ltvBps=${pr.risk.ltvBps}  (no floats in chaincode)`);

  const notional = Math.round(pr.bond.price * p.units);
  const batch = 'B-' + shortHash(String(pr.priceE6)).slice(0, 8);
  step(5, `CSE atomic DvP: ${buyer} pays wCBDC, gets the bond`);
  line(`  Both signed intents enter. ${faulty} is faulty and stays silent; 3 of 4 signatures is still enough.`);
  chain(`lock_asset(${batch}, BOND-1, +3600s)`);
  chain(`settle_leg(${batch}, BOND-1, ${buyer})`);
  line(`  batch state: SETTLED   signers: [${validators.filter((v) => v !== faulty).map((v) => `'${v}'`).join(', ')}]`);
  line(`  owner now: ${buyer}   cash: ${buyer}=${money(500000 - notional)}  ${issuer}=${money(notional)}`);
  let prev = batch;
  for (let i = 1; i < ENGINE_STATES.length; i++) {
    prev = shortHash(prev + ENGINE_STATES[i]);
    line(`  audit: ${ENGINE_STATES[i - 1].padStart(16)} -> ${ENGINE_STATES[i].padEnd(15)} hash ${prev}`, 'audit');
  }
  line(`  audit chain verifies: True   reconciliation: {'settled': 1, 'matched': 1, 'rate': 1.0, 'orphans': []}`, 'hi');

  const c = pr.coll;
  step(6, 'Collateralisation: pledge the bond, borrow, repay, auto-release');
  chain('lock_collateral(BOND-1)');
  line(`  borrow ${p.borrowShare === 50 ? 'half' : `${p.borrowShare}%`} the limit: INR ${money(c.borrow)}`);
  line(`  RiskAwareSmartOrderRouter splits the funding ask: {${c.fills.map((f) => `'${f.id}': ${f.amount}`).join(', ')}}`);
  chain(`borrow(BOND-1, ${c.borrow})`);
  line(`  borrow rate (utilisation ${Math.round(c.util * 100)}%) = ${c.rate.toFixed(2)}%`);
  chain('release_collateral(BOND-1)');
  line('  release while in debt is refused: debt outstanding', 'warn');
  chain(`repay(BOND-1, ${c.borrow})`);
  chain('release_collateral(BOND-1)');
  line('  after repay: status=FREE  position=None');

  line('');
  line(RULE, 'rule');
  line('DONE: Kalman -> Vasicek -> bond price -> ES/LTV -> chain oracle -> BFT DvP -> collateral loop, all on one bond', 'done');
  line(RULE, 'rule');
  return out;
}
