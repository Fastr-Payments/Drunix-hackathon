import React from 'react';
import { RotateCcw, ArrowRight, Loader2 } from 'lucide-react';
import { DEFAULT_PARAMS, VENUES, BOND2_TERMS } from '../lib/quant.js';
import RateChart from './RateChart.jsx';
import { Card, Stat, Pill, inputCls, inr, num } from './ui.jsx';

function Slider({ label, value, min, max, step, onChange, fmt = (v) => v }) {
  return (
    <label className="block">
      <div className="flex justify-between text-[11px] font-mono"><span className="uppercase tracking-widest text-muted">{label}</span><span className="text-white">{fmt(value)}</span></div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full mt-1.5" />
    </label>
  );
}

function NumIn({ label, value, step, onChange, suffix }) {
  return (
    <label className="block">
      <span className="text-[10px] uppercase tracking-widest text-muted font-mono">{label}</span>
      <div className="relative mt-1">
        <input type="number" step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className={`${inputCls} ${suffix ? 'pr-8' : ''}`} />
        {suffix && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted">{suffix}</span>}
      </div>
    </label>
  );
}

export default function BondPricing({ pricing, setParams, mc }) {
  const p = pricing.params;
  const set = (patch) => setParams((cur) => ({ ...cur, ...patch }));
  const isDefault = JSON.stringify(p) === JSON.stringify(DEFAULT_PARAMS);
  const c = pricing.coll;

  const pipeline = [
    ['Kalman', `r0 ${pricing.kal.r0.toFixed(4)}%`],
    ['Vasicek', `P(0,2y) ${pricing.zcb2.toFixed(5)}`],
    ['Bond price', pricing.bond.price.toFixed(3)],
    ['ES → LTV', `${(pricing.risk.ltv * 100).toFixed(1)}%`],
    ['Chain oracle', `${pricing.risk.ltvBps} bps`],
    ['Collateral', inr(c.borrow)],
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight">Pricing the bond with Vasicek</h1>
          <p className="mt-1 text-sm text-muted">A dummy 8% two-year corporate bond, priced in your browser. The default inputs reproduce the engine run from the terminal recording.</p>
        </div>
        <button onClick={() => setParams(DEFAULT_PARAMS)} disabled={isDefault}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-line text-sm text-[#d4d6dc] hover:bg-white/5 disabled:opacity-40"><RotateCcw className="w-4 h-4" />Reset to recorded run</button>
      </div>

      {/* pipeline */}
      <div className="rounded-2xl border border-line bg-panel p-3 overflow-x-auto scroll-thin">
        <div className="flex items-center gap-2 min-w-max">
          {pipeline.map(([k, v], i) => (
            <React.Fragment key={k}>
              {i > 0 && <ArrowRight className="w-4 h-4 text-muted shrink-0" />}
              <div className="rounded-xl border border-line bg-black/30 px-3.5 py-2">
                <div className="text-[10px] uppercase tracking-widest text-muted font-mono">{i + 1}. {k}</div>
                <div className="text-sm font-semibold text-white font-mono">{v}</div>
              </div>
            </React.Fragment>
          ))}
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-5">
        <Card title="1 · Kalman filter: clean starting rate" className="lg:col-span-4">
          <p className="text-xs text-[#a3a7b0]">Three noisy yield quotes become one filtered starting rate r0. The gain k = P/(P+R) falls as the filter grows more certain.</p>
          <div className="mt-4 grid grid-cols-3 gap-2">
            {p.quotes.map((q, i) => (
              <NumIn key={i} label={`Quote ${i + 1}`} step="0.01" suffix="%" value={q}
                onChange={(v) => set({ quotes: p.quotes.map((x, k) => (k === i ? v : x)) })} />
            ))}
          </div>
          <table className="mt-4 w-full text-xs font-mono tabular">
            <thead className="text-muted text-[10px] uppercase tracking-widest"><tr><th className="text-left pb-1.5 font-medium">Quote</th><th className="text-right pb-1.5 font-medium">Gain k</th><th className="text-right pb-1.5 font-medium">Filtered</th></tr></thead>
            <tbody>
              {pricing.kal.rows.map((r, i) => (
                <tr key={i} className="border-t border-line"><td className="py-1.5 text-[#d4d6dc]">{r.quote.toFixed(2)}%</td><td className="text-right text-muted">{r.K === null ? 'prior' : r.K.toFixed(3)}</td><td className="text-right text-white">{r.est.toFixed(4)}%</td></tr>
              ))}
            </tbody>
          </table>
          <div className="mt-4"><Stat label="r0 (starting short rate)" value={`${pricing.kal.r0.toFixed(4)}%`} accent /></div>
        </Card>

        <Card title="2 · Vasicek short-rate model" className="lg:col-span-8"
          right={<code className="font-mono text-xs text-[#c9a3ff]">dr = a(b − r)dt + σ dW</code>}>
          <div className="grid sm:grid-cols-3 gap-4">
            <Slider label="a · pull speed" value={p.a} min={0.05} max={1.5} step={0.05} onChange={(a) => set({ a })} fmt={(v) => v.toFixed(2)} />
            <Slider label="b · long-run rate" value={p.b} min={4} max={10} step={0.25} onChange={(b) => set({ b })} fmt={(v) => `${v.toFixed(2)}%`} />
            <Slider label="σ · volatility" value={p.sigma} min={0.002} max={0.03} step={0.001} onChange={(sigma) => set({ sigma })} fmt={(v) => v.toFixed(3)} />
          </div>
          <div className="mt-4"><RateChart r0={pricing.r0} a={p.a} b={pricing.b} sigma={p.sigma} /></div>
          <div className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-3">
            <Stat label="Mean after 0.25y" value={`${(pricing.step.mean * 100).toFixed(4)}%`} sub="drifts toward b" />
            <Stat label="Std dev after 0.25y" value={`${(pricing.step.sd * 100).toFixed(4)}%`} sub={`Z=±1 → ${((pricing.step.mean - pricing.step.sd) * 100).toFixed(2)}–${((pricing.step.mean + pricing.step.sd) * 100).toFixed(2)}%`} />
            <Stat label="P(0,2y) closed form" value={pricing.zcb2.toFixed(5)} accent />
            <Stat label="Monte Carlo 100k paths" value={mc === null ? <span className="inline-flex items-center gap-2 text-muted text-base"><Loader2 className="w-4 h-4 animate-spin" />running</span> : mc.toFixed(5)}
              sub={mc === null ? 'E[exp(−∫r dt)]' : `diff ${((mc - pricing.zcb2) * 1e5).toFixed(1)}e-5`} />
          </div>
        </Card>
      </div>

      <div className="grid lg:grid-cols-12 gap-5">
        <Card title="3 · Bond price: discount every cashflow" className="lg:col-span-6">
          <div className="grid grid-cols-4 gap-2">
            <NumIn label="Coupon" step="0.25" suffix="%" value={p.coupon} onChange={(coupon) => set({ coupon })} />
            <NumIn label="Years" step="1" value={p.years} onChange={(years) => set({ years: Math.max(1, Math.min(10, Math.round(years) || 1)) })} />
            <NumIn label="Spread" step="10" suffix="bp" value={p.spreadBps} onChange={(spreadBps) => set({ spreadBps })} />
            <NumIn label="Units" step="100" value={p.units} onChange={(units) => set({ units: Math.max(1, units) })} />
          </div>
          <table className="mt-4 w-full text-xs font-mono tabular">
            <thead className="text-muted text-[10px] uppercase tracking-widest"><tr>
              <th className="text-left pb-1.5 font-medium">Year</th><th className="text-right pb-1.5 font-medium">Cashflow</th><th className="text-right pb-1.5 font-medium">P(0,t)</th><th className="text-right pb-1.5 font-medium">× e^(−s·t)</th><th className="text-right pb-1.5 font-medium">PV</th>
            </tr></thead>
            <tbody>
              {pricing.bond.rows.map((r) => (
                <tr key={r.t} className="border-t border-line"><td className="py-1.5 text-[#d4d6dc]">{r.t}</td><td className="text-right text-[#d4d6dc]">{r.cf.toFixed(1)}</td><td className="text-right text-muted">{r.zcb.toFixed(5)}</td><td className="text-right text-white">{r.df.toFixed(5)}</td><td className="text-right text-white">{r.pv.toFixed(3)}</td></tr>
              ))}
            </tbody>
          </table>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <Stat label="Price per 100 face" value={pricing.bond.price.toFixed(3)} accent />
            <Stat label={`${num(p.units)} units`} value={inr(pricing.bond.price * p.units)} sub="notional in INR wCBDC" />
          </div>
          <p className="mt-3 text-[11px] text-muted">Swap leg {BOND2_TERMS.isin} ({BOND2_TERMS.coupon}% {BOND2_TERMS.years}Y, {BOND2_TERMS.spreadBps} bp) prices at {pricing.bond2.price.toFixed(3)} on the same curve.</p>
        </Card>

        <Card title="4 · Risk → dynamic LTV → chain oracle" className="lg:col-span-6">
          <p className="text-xs text-[#a3a7b0]">The engine's risk_metrics() gives a 10-day 99% VaR and Expected Shortfall. LTV = 1 − (haircut + k·ES), floored to 50 bp, then written on-chain as integers.</p>
          <div className="mt-4 grid grid-cols-4 gap-2">
            <NumIn label="VaR 99" step="0.01" suffix="%" value={p.var99} onChange={(var99) => set({ var99 })} />
            <NumIn label="ES 99" step="0.01" suffix="%" value={p.es99} onChange={(es99) => set({ es99 })} />
            <NumIn label="Haircut" step="1" suffix="%" value={p.haircut} onChange={(haircut) => set({ haircut })} />
            <NumIn label="k" step="0.5" value={p.esMult} onChange={(esMult) => set({ esMult })} />
          </div>
          <div className="mt-4 rounded-xl border border-line bg-black/40 px-4 py-3 font-mono text-xs text-[#d4d6dc]">
            LTV = 1 − ({p.haircut}% + {p.esMult} × {p.es99.toFixed(2)}%) = {(pricing.risk.raw * 100).toFixed(2)}% → <span className="text-mint">{(pricing.risk.ltv * 100).toFixed(1)}%</span>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <Stat label="ltvBps" value={pricing.risk.ltvBps} sub="integer, on-chain" />
            <Stat label="priceE6" value={pricing.priceE6} sub="no floats in chaincode" />
          </div>
          <div className="mt-3 rounded-lg border border-sky-400/20 bg-sky-400/5 px-3 py-2 font-mono text-[11px] text-sky-300">[chain] update_risk(INE-DEMO-001, {pricing.risk.ltvBps}, {pricing.priceE6})</div>
        </Card>
      </div>

      <Card title="5 · Collateral loop: pledge, borrow, repay, release">
        <div className="grid lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 space-y-3">
            <Slider label="Borrow share of limit" value={p.borrowShare} min={10} max={100} step={5} onChange={(borrowShare) => set({ borrowShare })} fmt={(v) => `${v}%`} />
            <div className="grid grid-cols-2 gap-3">
              <Stat label="Collateral value" value={inr(c.value)} />
              <Stat label={`Limit at ${(pricing.risk.ltv * 100).toFixed(1)}% LTV`} value={inr(c.limit)} />
              <Stat label="Borrowed" value={inr(c.borrow)} accent />
              <Stat label={`Rate at ${Math.round(c.util * 100)}% utilisation`} value={`${c.rate.toFixed(2)}%`} sub="5% + 8% × utilisation" />
            </div>
          </div>
          <div className="lg:col-span-7">
            <div className="text-[11px] uppercase tracking-widest text-muted font-mono mb-2">Risk-aware smart order router · funding split</div>
            <table className="w-full text-sm tabular">
              <thead className="text-[10px] uppercase tracking-widest text-muted font-mono"><tr><th className="text-left pb-2 font-medium">Venue</th><th className="text-right pb-2 font-medium">Rate</th><th className="text-right pb-2 font-medium">Depth</th><th className="text-right pb-2 font-medium">Allocated</th></tr></thead>
              <tbody>
                {VENUES.map((v) => {
                  const fill = c.fills.find((f) => f.id === v.id)?.amount ?? 0;
                  return (
                    <tr key={v.id} className="border-t border-line">
                      <td className="py-2"><div className="text-white font-mono text-xs">{v.id}</div><div className="text-[11px] text-muted">{v.name}</div></td>
                      <td className="text-right font-mono text-[#d4d6dc]">{v.rate.toFixed(2)}%</td>
                      <td className="text-right font-mono text-muted">{num(v.depth)}</td>
                      <td className="text-right">
                        <div className={`font-mono ${fill ? 'text-white' : 'text-muted'}`}>{num(fill)}</div>
                        <div className="h-1 mt-1 rounded bg-white/5"><div className="h-1 rounded bg-brand" style={{ width: `${(fill / v.depth) * 100}%` }} /></div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {c.unfilled > 0 && <p className="mt-2 text-xs text-amber-300">₹{num(c.unfilled)} exceeds venue depth and stays unfilled.</p>}
            <div className="mt-3 flex flex-wrap gap-1.5">
              {['lock_collateral', 'borrow', 'release refused (debt)', 'repay', 'release_collateral'].map((s, i) => <Pill key={s} tone={i === 2 ? 'amber' : i === 4 ? 'green' : 'blue'}>{i + 1}. {s}</Pill>)}
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
