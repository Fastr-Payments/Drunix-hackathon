// FastrPay pricing pipeline (browser port of examples/basic_example.py).
// Kalman -> Vasicek -> bond price -> ES/LTV -> on-chain oracle -> collateral.
// All numbers are dummy demo values.

export const DEFAULT_PARAMS = {
  quotes: [7.1, 7.14, 7.12], // noisy yield quotes, %
  a: 0.4, // mean-reversion speed
  b: 7.0, // long-run rate, %
  sigma: 0.012, // volatility per sqrt-year
  coupon: 8, // annual coupon, %
  face: 100,
  years: 2,
  spreadBps: 150, // credit spread over the Vasicek curve
  units: 1000,
  var99: 0.51, // 10-day VaR 99%, % (output of risk_metrics in the engine run)
  es99: 1.14, // 10-day ES 99%, %
  haircut: 10, // base haircut, %
  esMult: 4, // ES multiplier in the LTV rule
  borrowShare: 50, // % of the credit limit drawn in the collateral loop
};

// Second dummy bond, used as the other leg of a SWAP.
export const BOND2_TERMS = { isin: 'INE-DEMO-002', coupon: 7.25, face: 100, years: 3, spreadBps: 120 };

// Kalman tuning that reproduces the engine run: 7.10, 7.14, 7.12 -> r0 = 7.1199%
export const KALMAN = { R: 0.0004, Q: 0.000001, P0: 0.00039545 };

/** Scalar Kalman filter on a random-walk state. Quotes in %. */
export function kalmanFilter(quotes, { R, Q, P0 } = KALMAN) {
  let x = quotes[0];
  let P = P0;
  const rows = [{ quote: quotes[0], est: x, K: null }];
  for (let i = 1; i < quotes.length; i++) {
    P += Q;
    const K = P / (P + R);
    x += K * (quotes[i] - x);
    P *= 1 - K;
    rows.push({ quote: quotes[i], est: x, K });
  }
  return { rows, r0: x };
}

export const vasicekB = (a, T) => (1 - Math.exp(-a * T)) / a;

/** Closed-form Vasicek zero-coupon price P(0,T). r0, b as decimals. */
export function zeroCoupon(r0, a, b, sigma, T) {
  const B = vasicekB(a, T);
  const lnA = ((B - T) * (a * a * b - (sigma * sigma) / 2)) / (a * a) - (sigma * sigma * B * B) / (4 * a);
  return Math.exp(lnA - B * r0);
}

/** Exact one-step transition of the short rate. */
export function oneStep(r0, a, b, sigma, dt) {
  const e = Math.exp(-a * dt);
  return { mean: r0 * e + b * (1 - e), sd: sigma * Math.sqrt((1 - Math.exp(-2 * a * dt)) / (2 * a)) };
}

export function mulberry32(seed) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussianSource(rng) {
  let spare = null;
  return () => {
    if (spare !== null) {
      const s = spare;
      spare = null;
      return s;
    }
    let u = 0;
    while (u === 0) u = rng();
    const v = rng();
    const m = Math.sqrt(-2 * Math.log(u));
    spare = m * Math.sin(2 * Math.PI * v);
    return m * Math.cos(2 * Math.PI * v);
  };
}

/** Monte Carlo check: E[exp(-∫ r dt)] over `paths` exact-discretised Vasicek paths. */
export function monteCarloZCB({ r0, a, b, sigma, T = 2, paths = 100000, steps = 100, seed = 42 }) {
  const dt = T / steps;
  const { sd } = oneStep(0, a, b, sigma, dt);
  const e = Math.exp(-a * dt);
  const drift = b * (1 - e);
  const z = gaussianSource(mulberry32(seed));
  let sum = 0;
  for (let p = 0; p < paths; p++) {
    let r = r0;
    let integral = 0;
    for (let s = 0; s < steps; s++) {
      const next = r * e + drift + sd * z();
      integral += 0.5 * (r + next) * dt;
      r = next;
    }
    sum += Math.exp(-integral);
  }
  return sum / paths;
}

/** Sample paths for the chart. Returns { t: number[], paths: number[][] } in %. */
export function samplePaths({ r0, a, b, sigma, T = 2, n = 28, steps = 104, seed = 7 }) {
  const dt = T / steps;
  const { sd } = oneStep(0, a, b, sigma, dt);
  const e = Math.exp(-a * dt);
  const z = gaussianSource(mulberry32(seed));
  const t = Array.from({ length: steps + 1 }, (_, i) => i * dt);
  const paths = [];
  for (let p = 0; p < n; p++) {
    let r = r0;
    const path = [r * 100];
    for (let s = 0; s < steps; s++) {
      r = r * e + b * (1 - e) + sd * z();
      path.push(r * 100);
    }
    paths.push(path);
  }
  return { t, paths };
}

/** Discount each annual cashflow with Vasicek P(0,t) x exp(-spread·t). */
export function priceBond({ coupon, face, years, spreadBps }, r0, a, b, sigma) {
  const s = spreadBps / 10000;
  const rows = [];
  for (let t = 1; t <= years; t++) {
    const cf = (coupon / 100) * face + (t === years ? face : 0);
    const zcb = zeroCoupon(r0, a, b, sigma, t);
    const df = zcb * Math.exp(-s * t);
    rows.push({ t, cf, zcb, df, pv: cf * df });
  }
  return { rows, price: rows.reduce((acc, r) => acc + r.pv, 0) };
}

/** LTV = 1 - (haircut + k·ES), floored to 50 bps so the chaincode stores an integer. */
export function riskToLtv({ es99, haircut, esMult }) {
  const raw = 1 - (haircut + esMult * es99) / 100;
  const ltvBps = Math.max(0, Math.floor(raw * 200) * 50);
  return { raw, ltv: ltvBps / 10000, ltvBps };
}

// Funding venues for the collateral loop (cheapest first wins).
export const VENUES = [
  { id: 'Venue_C', name: 'Bank desk (Tier 1)', rate: 8.95, depth: 30000 },
  { id: 'Venue_A', name: 'Institutional pool', rate: 9.02, depth: 60000 },
  { id: 'Venue_B', name: 'Automated market maker', rate: 9.1, depth: 20000 },
];

export function routeFunding(amount) {
  let left = amount;
  const fills = [];
  for (const v of [...VENUES].sort((x, y) => x.rate - y.rate)) {
    if (left <= 0) break;
    const take = Math.min(left, v.depth);
    fills.push({ ...v, amount: take });
    left -= take;
  }
  return { fills, unfilled: left };
}

/** Borrow-rate curve: 5% base + 8% x utilisation. */
export const borrowRate = (util) => 5 + 8 * util;

export function collateral({ price, units, ltv, borrowShare }) {
  const value = price * units;
  const limit = value * ltv;
  const borrow = Math.floor((limit * borrowShare) / 100);
  const util = limit > 0 ? borrow / limit : 0;
  return { value, limit, borrow, util, rate: borrowRate(util), ...routeFunding(borrow) };
}

/** Everything except the Monte Carlo check (which runs off the main render). */
export function computeAll(p) {
  const kal = kalmanFilter(p.quotes);
  const r0 = kal.r0 / 100;
  const b = p.b / 100;
  const step = oneStep(r0, p.a, b, p.sigma, 0.25);
  const zcb2 = zeroCoupon(r0, p.a, b, p.sigma, 2);
  const bond = priceBond(p, r0, p.a, b, p.sigma);
  const bond2 = priceBond(BOND2_TERMS, r0, p.a, b, p.sigma);
  const risk = riskToLtv(p);
  const priceE6 = Math.round(bond.price * 1e6);
  const coll = collateral({ price: bond.price, units: p.units, ltv: risk.ltv, borrowShare: p.borrowShare });
  return { params: p, kal, r0, b, step, zcb2, bond, bond2, risk, priceE6, coll };
}
