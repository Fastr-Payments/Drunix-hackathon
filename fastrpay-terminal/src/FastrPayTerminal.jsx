import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  ChevronDown, Search,
  Activity, ShieldCheck, Cpu, Globe, CheckCircle, X, TrendingUp, TrendingDown,
  ArrowRightLeft, Server, Lock, Loader2, Copy, Download
} from 'lucide-react';
import DvPDemo from './DvPDemo.jsx';
import { FaYoutube, FaXTwitter, FaDiscord, FaReddit, FaGithub } from 'react-icons/fa6';

// FastrPay logo mark (also available as /logo.svg)
function FastrLogo({ className = 'w-8 h-8' }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-label="FastrPay">
      <defs>
        <linearGradient id="fpg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop stopColor="#9945FF" /><stop offset="1" stopColor="#14F195" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="#0b0b0d" />
      <path d="M20 14h10v36H20z" fill="url(#fpg)" />
      <path d="M30 14h20l-6 8H30z" fill="url(#fpg)" />
      <path d="M30 29h14l-6 8H30z" fill="url(#fpg)" />
    </svg>
  );
}

const fmt = (n) => new Intl.NumberFormat('en-US').format(n);

const VENUES = [
  { name: 'Institutional Dark Pool', id: 'Venue_A', rate: 5.12, variance: '0.02', depth: 50000000, status: 'Active' },
  { name: 'Bank Desk (Tier 1)', id: 'Venue_C', rate: 5.13, variance: '0.01', depth: 100000000, status: 'Active' },
  { name: 'Automated Market Maker', id: 'Venue_B', rate: 5.15, variance: '0.05', depth: 10000000, status: 'High Vol' },
];

// Steps follow the "Atomic DvP via CSE, Drunix and wCBDC" sequence diagram
const SETTLEMENT_STEPS = [
  { n: '1-2', actor: 'Marketplace / UMI', label: 'Select asset + checkout, KYC / risk approval' },
  { n: '3', actor: 'Wallets', label: 'Buyer + seller signed intents received' },
  { n: '4', actor: 'FastrPay CSE', label: 'Validate, BFT batch, commitment' },
  { n: '5-6', actor: 'wCBDC Platform', label: 'Earmark(batchId, amount) → Earmark ACK' },
  { n: '7-8', actor: 'Drunix', label: 'LockAsset(batchId, expiry) → Commit event: LOCKED' },
  { n: '9', actor: 'FastrPay CSE', label: 'Commit decision + proof' },
  { n: '10', actor: 'wCBDC Platform', label: 'Debit(batchId, proof)' },
  { n: '11-13', actor: 'Drunix', label: 'SettleLeg(proof) → verify, transfer → Commit event: TRANSFERRED' },
  { n: '14-15', actor: 'Marketplace / UMI', label: 'SETTLED + proof ref → trade & delivery confirmation' },
];

const TABS = ['Nexus', 'FX', 'Bond Match', 'Swaps', 'Tokenized', 'Netting', 'Blotter'];

const SEED_FEED = [
  { quote: 5.12, venue: 'Venue_A' }, { quote: 5.15, venue: 'Venue_B' }, { quote: 5.11, venue: 'Venue_C' },
  { quote: 5.18, venue: 'Venue_B' }, { quote: 5.13, venue: 'Venue_C' }, { quote: 5.14, venue: 'Venue_A' },
];

// Scalar Kalman filter: random-walk state, noisy observation
function runKalman(prev, z, R = 0.02) {
  const Q = 0.0001;
  const P = prev.P + Q;
  const K = P / (P + R);
  return { x: prev.x + K * (z - prev.x), P: (1 - K) * P };
}

function route(amount) {
  let remaining = amount;
  const fills = [];
  [...VENUES].sort((a, b) => a.rate - b.rate).forEach((v) => {
    if (remaining <= 0) return;
    const take = Math.min(remaining, v.depth);
    fills.push({ ...v, amount: take });
    remaining -= take;
  });
  const filled = amount - remaining;
  const blended = filled ? fills.reduce((s, f) => s + f.rate * f.amount, 0) / filled : 0;
  return { fills, filled, unfilled: remaining, blended };
}

const timeStr = (d = new Date()) => d.toTimeString().slice(0, 8);

export default function FastrPayTerminal() {
  const [liquidityAmount, setLiquidityAmount] = useState('80,000,000');
  const [activeTab, setActiveTab] = useState('swaps');
  const [modal, setModal] = useState(null); // { ref, order, step, done, at }
  const [feed, setFeed] = useState([]);
  const [clock, setClock] = useState(new Date());
  const kalman = useRef({ x: 5.13, P: 0.01 });
  const idRef = useRef(0);

  const amount = Number(liquidityAmount.replace(/,/g, '')) || 0;
  const plan = useMemo(() => route(amount), [amount]);
  const totalDepth = VENUES.reduce((s, v) => s + v.depth, 0);

  // Live Kalman feed
  useEffect(() => {
    const push = (obs) => {
      kalman.current = runKalman(kalman.current, obs.quote);
      const est = kalman.current.x;
      setFeed((f) => [{
        id: ++idRef.current, time: timeStr(), quote: obs.quote, venue: obs.venue,
        est, trend: obs.quote >= est ? 'up' : 'down',
      }, ...f].slice(0, 12));
    };
    SEED_FEED.forEach(push);
    const t = setInterval(() => {
      const v = VENUES[Math.floor(Math.random() * 3)];
      push({ venue: v.id, quote: +(v.rate + (Math.random() - 0.5) * 0.08).toFixed(3) });
    }, 2200);
    const c = setInterval(() => setClock(new Date()), 1000);
    return () => { clearInterval(t); clearInterval(c); };
  }, []);

  // Drive the settlement sequence once a modal is open
  useEffect(() => {
    if (!modal || modal.done) return;
    const t = setTimeout(() => {
      setModal((m) => (m ? (m.step + 1 >= SETTLEMENT_STEPS.length
        ? { ...m, step: SETTLEMENT_STEPS.length, done: true }
        : { ...m, step: m.step + 1 }) : m));
    }, 650);
    return () => clearTimeout(t);
  }, [modal]);

  const handleAmountChange = (e) => {
    const v = e.target.value.replace(/\D/g, '');
    setLiquidityAmount(v ? fmt(Number(v)) : '');
  };

  const handleRouteAndSettle = () => {
    if (!amount || plan.filled <= 0) return;
    setModal({
      ref: `FST-DRNX-${Math.floor(Math.random() * 90000000 + 10000000)}`,
      batchId: 'b' + Math.random().toString(16).slice(2, 10),
      order: { amount: plan.filled, blended: plan.blended, fills: plan.fills, unfilled: plan.unfilled },
      step: 0, done: false, at: new Date(),
    });
  };

  const details = modal && [
    `Ref: ${modal.ref}`, `BatchId: ${modal.batchId}`,
    `Collateral: UK GILT (DIGIT) -> GBP (wCBDC)`,
    `Notional: GBP ${fmt(modal.order.amount)}`,
    `Blended rate: ${modal.order.blended.toFixed(3)}%`,
    ...modal.order.fills.map((f) => `  ${f.id} @ ${f.rate.toFixed(3)}%: GBP ${fmt(f.amount)}`),
    `Executed: ${modal.at.toUTCString()}`,
  ].join('\n');

  const download = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([details], { type: 'text/plain' }));
    a.download = `${modal.ref}.txt`;
    a.click();
  };

  const pnl = (amount * 0.00037).toFixed(0);
  const stats = [
    ['Position', '31 instruments open', '18 long · 13 short'],
    ['Largest long', 'UK GILT 4.25% 2032', '+£10.5m'],
    ['Largest short', 'SONIA 5Y', '-£7.5m', 'text-red-400'],
    ['Orders', modal ? '1 working' : '0 working', `${modal?.done ? 1 : 0} filled`],
    ['P&L vs fix', `+£${fmt(Number(pnl))}`, 'Marked to venue fix', 'text-emerald-400'],
    ['Net exposure', `£${fmt(amount)}`, 'Nominal, GBP'],
    ['Settlement', modal?.done ? '1 fill settled' : 'Awaiting fills', 'GBP · wCBDC · Drunix'],
  ];

  const tickerItems = [
    ['UKT 0.125 31/01/28', '93.802'], ['SONIA 5Y', '3.8412'], ['GBPIRS6M', '0.03760'],
    ['USD fix', '1.11950'], ['UKT 0.875 31/01/46', '46.372'], ['GBP/EUR', '1.1642'],
    ['Kalman est.', (kalman.current.x).toFixed(4) + '%'], ['USD/PLN', '3.89985'],
  ];

  return (
    <div className="min-h-screen bg-black text-slate-300 font-sans selection:bg-purple-900 selection:text-white pb-10"
      >

      {/* HEADER */}
      <header className="sticky top-0 z-40 h-[68px] flex items-center justify-between px-6 border-b border-white/10 bg-black/90 backdrop-blur">
        <div className="flex items-center gap-10">
          <a href="#top" className="flex items-center gap-2.5">
            <FastrLogo className="w-9 h-9" />
            <span className="text-white text-[22px] font-semibold tracking-[0.12em]">FASTRPAY</span>
          </a>
          <nav className="hidden lg:flex gap-8 text-[15px] text-[#d0d0d8]">
            {['Use FastrPay', 'Build', 'Enterprise', 'Products', 'Ecosystem'].map((n) => (
              <a key={n} href="#terminal" className="flex items-center gap-1 hover:text-white transition-colors">
                {n}<ChevronDown className="w-3.5 h-3.5 text-[#8a8f9a]" />
              </a>
            ))}
          </nav>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <button className="hidden md:flex items-center gap-3 h-11 px-4 rounded-xl border border-white/10 bg-[#0d0d0f] text-[#d0d0d8]">
            <Search className="w-4 h-4" />
            <kbd className="px-2 py-0.5 rounded bg-white/10 text-[11px] font-mono">⌘K</kbd>
          </button>
          <button className="hidden md:flex items-center gap-2 text-[#d0d0d8]"><Globe className="w-4 h-4" />EN</button>
        </div>
      </header>

      <DvPDemo />

      {/* TERMINAL HEADING */}
      <section id="terminal" className="px-6 md:px-[50px] pt-24 pb-6 border-t border-white/10">
        <SectionHead title="Live liquidity router terminal" />
        <div className="mt-8 flex flex-wrap items-center gap-2">
          {TABS.map((tab) => {
            const k = tab.toLowerCase();
            return (
              <button key={tab} onClick={() => setActiveTab(k)}
                className={`px-5 py-2 rounded-full border text-sm transition-colors ${activeTab === k
                  ? 'bg-white text-black border-white' : 'border-white/15 text-[#d0d0d8] hover:bg-white/10'}`}>{tab}</button>
            );
          })}
        </div>
      </section>

      {/* TERMINAL TITLE BAR */}
      <div className="mx-6 md:mx-[50px] flex flex-wrap items-center justify-between gap-3 px-5 py-3 rounded-t-3xl border border-white/10 bg-[#0b0b0d] text-[11px] font-mono">
        <div className="flex items-center gap-3">
          <span className="text-[#8a8f9a] tracking-[0.2em]">TERMINAL</span>
          <span className="hidden md:inline text-[#8a8f9a]">UTC {timeStr(new Date(clock.getTime() + clock.getTimezoneOffset() * 60000))}</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-2 px-3 py-1.5 rounded-full text-black font-bold tracking-wider" style={{ background: 'linear-gradient(90deg,#9945FF,#14F195)' }}>
            <span className="w-1.5 h-1.5 rounded-full bg-black animate-pulse" /> LIVE
          </span>
          <span className="flex items-center gap-2 px-3 py-1.5 rounded-full border border-white/10 text-[#14F195]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#14F195]" /> Drunix Ledger
          </span>
          <span className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-full border border-white/10 text-[#00C2FF]">
            <ShieldCheck className="w-3.5 h-3.5" /> wCBDC Active
          </span>
        </div>
      </div>

      {/* POSITION STATS BAR */}
      <div className="mx-6 md:mx-[50px] grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 border-x border-b border-white/10 bg-[#0b0b0d] text-xs">
        {stats.map(([label, value, sub, color]) => (
          <div key={label} className="px-4 py-3 border-r border-white/5 last:border-r-0">
            <div className="text-[10px] uppercase tracking-widest text-[#8a8f9a] font-mono">{label}</div>
            <div className={`font-semibold text-sm mt-0.5 ${color || 'text-white'}`}>{value}</div>
            <div className="text-[11px] text-[#8a8f9a]">{sub}</div>
          </div>
        ))}
      </div>

      {/* MODULE TABS */}
      <div id="terminal" className="flex justify-center px-6 pb-6">
        <nav className="flex flex-wrap justify-center gap-1 rounded-full border border-white/10 bg-white/[0.03] p-1 text-sm">
          {TABS.map((tab) => {
            const k = tab.toLowerCase();
            return (
              <button key={tab} onClick={() => setActiveTab(k)}
                className={`px-5 py-2 rounded-full transition-colors ${activeTab === k
                  ? 'bg-white/10 text-white shadow-[inset_0_-2px_0_#9945FF]' : 'text-[#8a8f9a] hover:text-slate-200'}`}>
                {tab}
              </button>
            );
          })}
        </nav>
      </div>

      {/* TERMINAL TITLE BAR */}
      <div className="mx-6 flex flex-wrap items-center justify-between gap-3 px-5 py-3 rounded-t-2xl border border-white/10 bg-black/60 text-[11px] font-mono">
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-2 text-white font-bold text-lg" style={{ fontFamily: '"Space Grotesk", sans-serif' }}>
            <Activity className="w-5 h-5 text-[#9945FF]" /> FASTR<span className="text-blue-500">P</span><span className="text-[#9945FF]">AY</span>
          </span>
          <span className="hidden md:inline text-[#8a8f9a]">UTC {timeStr(new Date(clock.getTime() + clock.getTimezoneOffset() * 60000))}</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#9945FF] text-white font-bold tracking-wider">
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" /> LIVE MARKETS
          </span>
          <span className="flex items-center gap-2 px-3 py-1.5 rounded-full border border-white/10 text-[#2fd27a]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#2fd27a]" /> Drunix Ledger
          </span>
          <span className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-full border border-white/10 text-blue-400">
            <ShieldCheck className="w-3.5 h-3.5" /> wCBDC Active
          </span>
        </div>
      </div>

      {/* POSITION STATS BAR */}
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 border-b border-white/10 bg-black/30 text-xs">
        {stats.map(([label, value, sub, color]) => (
          <div key={label} className="px-4 py-3 border-r border-white/5 last:border-r-0">
            <div className="text-[10px] uppercase tracking-widest text-[#8a8f9a] font-mono">{label}</div>
            <div className={`font-semibold text-sm mt-0.5 ${color || 'text-white'}`}>{value}</div>
            <div className="text-[11px] text-[#8a8f9a]">{sub}</div>
          </div>
        ))}
      </div>

      {/* MAIN GRID */}
      <main className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">

        {/* KALMAN FEED */}
        <section className="lg:col-span-3 panel flex flex-col max-h-[640px]">
          <PanelHeader icon={<Cpu className="w-4 h-4 text-purple-400" />} title="Kalman State Estimator"
            badge={<span className="text-[10px] uppercase font-mono text-red-400 border border-red-900/60 bg-red-950/40 px-2 py-0.5 rounded">Live</span>} />
          <div className="flex-1 overflow-y-auto p-3 space-y-2 font-mono text-xs custom-scrollbar">
            {feed.map((d) => (
              <div key={d.id} className="p-2.5 rounded bg-white/[0.03] border border-white/5 hover:bg-white/[0.06] transition-colors">
                <div className="flex justify-between text-[#8a8f9a] text-[10px]">
                  <span>{d.time} | {d.venue}</span><span>Vol: 1e-5</span>
                </div>
                <div className="flex justify-between items-center mt-1">
                  <span><span className="text-[#8a8f9a]">Observed </span><span className="text-slate-100">{d.quote.toFixed(3)}%</span></span>
                  {d.trend === 'up' ? <TrendingUp className="w-3.5 h-3.5 text-emerald-500" /> : <TrendingDown className="w-3.5 h-3.5 text-[#9945FF]" />}
                </div>
                <div className="flex justify-between mt-1.5 bg-blue-950/30 border border-blue-900/30 px-2 py-1 rounded">
                  <span className="text-blue-400">True rate (est.)</span>
                  <span className="text-blue-300 font-bold">{d.est.toFixed(4)}%</span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* VENUES */}
        <section className="lg:col-span-6 panel flex flex-col">
          <PanelHeader icon={<Globe className="w-4 h-4 text-blue-400" />} title="Fragmented Liquidity Venues"
            badge={<span className="text-xs font-mono text-slate-400">Optimal target: <strong className="text-red-400">{(plan.blended || 5.125).toFixed(3)}%</strong></span>} />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm font-mono">
              <thead className="text-[#8a8f9a] text-[11px] uppercase tracking-wider border-b border-white/10 bg-white/[0.02]">
                <tr>
                  <th className="px-4 py-3 font-medium">Venue</th>
                  <th className="px-4 py-3 font-medium text-right">Offer</th>
                  <th className="px-4 py-3 font-medium text-right">Variance</th>
                  <th className="px-4 py-3 font-medium text-right">Depth</th>
                  <th className="px-4 py-3 font-medium text-right">Allocation</th>
                  <th className="px-4 py-3 font-medium text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {VENUES.map((v) => {
                  const alloc = plan.fills.find((f) => f.id === v.id)?.amount || 0;
                  return (
                    <tr key={v.id} className="hover:bg-white/[0.04] transition-colors">
                      <td className="px-4 py-4">
                        <div className="font-semibold text-white">{v.id}</div>
                        <div className="text-xs text-[#8a8f9a]">{v.name}</div>
                      </td>
                      <td className="px-4 py-4 text-right font-bold text-amber-400">{v.rate.toFixed(3)}%</td>
                      <td className="px-4 py-4 text-right text-slate-400">{v.variance}</td>
                      <td className="px-4 py-4 text-right text-slate-200">£{fmt(v.depth)}</td>
                      <td className="px-4 py-4 text-right">
                        <div className={alloc ? 'text-red-400 font-bold' : 'text-slate-600'}>£{fmt(alloc)}</div>
                        <div className="h-1 mt-1 rounded bg-white/5"><div className="h-1 rounded bg-red-500 transition-all" style={{ width: `${(alloc / v.depth) * 100}%` }} /></div>
                      </td>
                      <td className="px-4 py-4 text-center">
                        <span className={`text-[10px] uppercase px-2 py-1 rounded border ${v.status === 'Active'
                          ? 'bg-emerald-950/30 border-emerald-900/50 text-emerald-400'
                          : 'bg-orange-950/30 border-orange-900/50 text-orange-400'}`}>{v.status}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {plan.unfilled > 0 && (
            <div className="mx-4 mt-3 text-xs font-mono text-orange-400 border border-orange-900/50 bg-orange-950/20 rounded px-3 py-2">
              Amount exceeds aggregate depth (£{fmt(totalDepth)}). £{fmt(plan.unfilled)} would remain unfilled.
            </div>
          )}
          <div className="mt-auto p-4 border-t border-white/10 flex items-center justify-between text-xs font-mono">
            <span className="text-[#8a8f9a]">Routing algorithm</span>
            <span className="text-blue-400 font-semibold bg-blue-950/30 px-2 py-1 rounded border border-blue-900/50">Risk-Aware Linear Bandit (RISE)</span>
          </div>
        </section>

        {/* ORDER ENTRY */}
        <section className="lg:col-span-3 flex flex-col gap-3">
          <div className="panel">
            <PanelHeader icon={<ArrowRightLeft className="w-4 h-4 text-red-400" />} title="Liquidity Order Entry" />
            <div className="p-5 flex flex-col gap-5">
              <div className="flex justify-between items-center bg-white/[0.03] p-3 rounded border border-white/10">
                <div>
                  <div className="text-[10px] uppercase text-[#8a8f9a] font-bold tracking-wider">Collateral</div>
                  <div className="font-mono font-bold text-white">UK GILT (DIGIT)</div>
                </div>
                <ArrowRightLeft className="w-4 h-4 text-[#8a8f9a]" />
                <div className="text-right">
                  <div className="text-[10px] uppercase text-[#8a8f9a] font-bold tracking-wider">Receive</div>
                  <div className="font-mono font-bold text-emerald-400">GBP (wCBDC)</div>
                </div>
              </div>

              <div>
                <label className="text-xs uppercase font-bold text-slate-400 tracking-wider">Notional amount (£)</label>
                <div className="relative mt-2">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-[#8a8f9a] font-mono text-xl">£</span>
                  <input type="text" value={liquidityAmount} onChange={handleAmountChange} placeholder="0"
                    className="w-full bg-black border border-white/10 rounded-lg py-4 pl-10 pr-4 text-2xl font-mono text-white text-right focus:outline-none focus:border-red-500 focus:ring-1 focus:ring-red-500 transition-all" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs font-mono">
                <Mini label="Max LTV" value="80.00%" />
                <Mini label="Est. blended rate" value={plan.filled ? plan.blended.toFixed(3) + '%' : '—'} accent />
              </div>

              <button onClick={handleRouteAndSettle} disabled={!!modal || !amount || plan.filled <= 0}
                className="w-full py-4 rounded-lg font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-2 bg-[#9945FF] hover:bg-[#b36bff] text-white shadow-[0_0_20px_rgba(153,69,255,0.4)] disabled:opacity-40 disabled:shadow-none disabled:cursor-not-allowed">
                {modal && !modal.done ? <><Server className="w-5 h-5 animate-pulse" /> Synchronizing via Drunix…</> : 'Route & Settle'}
              </button>
            </div>
          </div>
          <div className="text-[10px] text-slate-600 text-center uppercase tracking-wide font-mono">
            Execution governed by HMRC "No Gain No Loss" framework
          </div>
        </section>
      </main>

      {/* FOOTER */}
      <footer className="border-t border-white/10 bg-black px-6 md:px-[50px] py-14 text-sm">
        <div className="grid grid-cols-2 md:grid-cols-6 gap-8">
          {[['USE FASTRPAY', ['Use FastrPay', 'Wallets', 'Learn', 'Staking']],
            ['BUILD', ['Developer hub', 'Docs', 'Templates']],
            ['ENTERPRISE', ['Enterprise', 'Institutional payments', 'Tokenization', 'Reports']],
            ['PRODUCTS', ['Order router', 'Kalman estimator', 'Netting', 'Drunix bridge']],
            ['ECOSYSTEM', ['Network', 'Events', 'Community', 'News', 'Newsletter']],
            ['LEGAL', ['Disclaimer', 'Privacy Policy', 'Terms of Use', 'HMRC NGNL']]].map(([h, items]) => (
            <div key={h}>
              <div className="text-[11px] tracking-widest text-[#8a8f9a] mb-4">{h}</div>
              <ul className="space-y-3 text-white">{items.map((i) => <li key={i} className="hover:text-[#14F195] cursor-pointer">{i}</li>)}</ul>
            </div>
          ))}
        </div>
        <div className="mt-12 flex flex-wrap items-center justify-between gap-4 text-[#8a8f9a] text-xs">
          <span>© 2026 FastrPay. Prototype for demonstration; rates and venues are simulated.</span>
          <span className="flex items-center gap-5 text-lg text-[#d0d0d8]">
            <FastrLogo className="w-6 h-6" />
            <FaYoutube /><FaXTwitter /><FaDiscord /><FaReddit /><FaGithub />
          </span>
        </div>
      </footer>

      {/* TICKER */}
      <div className="fixed bottom-0 inset-x-0 h-9 bg-black border-t border-white/10 flex items-center overflow-hidden z-40">
        <div className="px-3 h-full flex items-center bg-[#9945FF] text-white text-[10px] font-bold tracking-widest shrink-0">FASTR PRINTS</div>
        <div className="ticker-track flex gap-10 whitespace-nowrap font-mono text-xs pl-6">
          {[...tickerItems, ...tickerItems].map(([k, v], i) => (
            <span key={i}><span className="text-[#8a8f9a]">{k}</span> <span className="text-white font-bold">{v}</span></span>
          ))}
        </div>
      </div>

      {/* SETTLEMENT / CONFIRMATION MODAL */}
      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm px-4">
          <div className="bg-[#0a0c14] border border-white/10 w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-xl shadow-[0_0_60px_rgba(153,69,255,0.15)] custom-scrollbar">
            <div className="h-0.5 bg-gradient-to-r from-blue-500 to-[#14F195]" />
            <div className="p-5 border-b border-white/10 flex justify-between items-start">
              <div className="flex gap-4 items-center">
                <div className={`w-11 h-11 rounded-full border flex items-center justify-center shrink-0 ${modal.done ? 'bg-emerald-950/50 border-emerald-500' : 'bg-white/5 border-white/20'}`}>
                  {modal.done ? <CheckCircle className="w-5 h-5 text-emerald-400" /> : <Loader2 className="w-5 h-5 text-red-400 animate-spin" />}
                </div>
                <div>
                  <h3 className="text-lg font-bold text-white">{modal.done ? 'Trade confirmation' : 'Atomic settlement in progress'}</h3>
                  <p className="text-[11px] font-mono text-[#8a8f9a]">FASTRPAY DvP · Ref {modal.ref}</p>
                </div>
              </div>
              <button onClick={() => modal.done && setModal(null)} disabled={!modal.done}
                className="text-[#8a8f9a] hover:text-white disabled:opacity-30"><X className="w-6 h-6" /></button>
            </div>

            <div className="p-5 space-y-5">
              <div className="flex items-center gap-2">
                <span className={`text-[10px] font-bold px-2 py-1 rounded-full border ${modal.done ? 'text-emerald-400 border-emerald-800 bg-emerald-950/40' : 'text-amber-400 border-amber-800 bg-amber-950/40'}`}>
                  {modal.done ? 'SETTLED' : 'WORKING'}
                </span>
                <span className="text-[10px] font-bold px-2 py-1 rounded-full border text-blue-400 border-blue-800 bg-blue-950/40">DvP · ATOMIC</span>
              </div>

              <div className="flex justify-between items-end">
                <div>
                  <div className="text-[10px] uppercase tracking-widest text-[#8a8f9a]">Blended rate</div>
                  <div className="text-3xl font-bold text-white font-mono">{modal.order.blended.toFixed(3)}%</div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] uppercase tracking-widest text-[#8a8f9a]">Notional</div>
                  <div className="text-3xl font-bold text-white font-mono">£{fmt(modal.order.amount)}</div>
                </div>
              </div>

              {/* Sequence diagram progress */}
              <div>
                <h4 className="text-[10px] uppercase font-bold text-[#8a8f9a] mb-2 tracking-widest">Settlement sequence · CSE → wCBDC → Drunix</h4>
                <ol className="space-y-1.5">
                  {SETTLEMENT_STEPS.map((s, i) => {
                    const state = i < modal.step ? 'done' : i === modal.step ? 'active' : 'wait';
                    return (
                      <li key={i} className={`flex items-center gap-3 px-3 py-2 rounded border text-xs transition-colors ${
                        state === 'done' ? 'border-emerald-900/50 bg-emerald-950/20' :
                        state === 'active' ? 'border-red-800/60 bg-red-950/20' : 'border-white/5 bg-white/[0.02] opacity-50'}`}>
                        <span className="w-4 shrink-0">
                          {state === 'done' ? <CheckCircle className="w-4 h-4 text-emerald-400" /> :
                            state === 'active' ? <Loader2 className="w-4 h-4 text-red-400 animate-spin" /> :
                              <span className="block w-2 h-2 rounded-full bg-slate-600 mx-1" />}
                        </span>
                        <span className="font-mono text-[#8a8f9a] w-10 shrink-0">{s.n}</span>
                        <span className="text-slate-400 w-32 shrink-0 hidden sm:block">{s.actor}</span>
                        <span className="text-slate-200">{s.label}</span>
                      </li>
                    );
                  })}
                </ol>
              </div>

              <div className="grid sm:grid-cols-2 gap-3 text-xs">
                <div className="rounded border border-white/10 bg-white/[0.02] p-3 space-y-1.5">
                  <div className="text-[10px] uppercase tracking-widest text-red-400 font-bold">Smart order routing split</div>
                  {modal.order.fills.map((f) => (
                    <div key={f.id} className="flex justify-between font-mono">
                      <span className="text-slate-400">{f.id} @ {f.rate.toFixed(3)}%</span>
                      <span className="text-white">£{fmt(f.amount)}</span>
                    </div>
                  ))}
                </div>
                <div className="rounded border border-white/10 bg-white/[0.02] p-3 space-y-1.5 font-mono">
                  <div className="text-[10px] uppercase tracking-widest text-red-400 font-bold">Instrument</div>
                  <Row k="Collateral" v="UK GILT (DIGIT)" />
                  <Row k="Cash leg" v="GBP (wCBDC)" />
                  <Row k="BatchId" v={modal.batchId} />
                  <Row k="Escrow" v={modal.step > 4 ? 'Locked' : 'Pending'} icon={modal.step > 4 && <Lock className="w-3 h-3 text-emerald-400" />} />
                </div>
              </div>

              <p className="text-[11px] text-slate-600">
                Executed {modal.at.toUTCString()}. Failure of lock/earmark or expiry before step 9 releases the lock and earmark and aborts the batch.
              </p>
            </div>

            <div className="p-4 border-t border-white/10 flex gap-2 justify-end bg-black/30">
              <button disabled={!modal.done} onClick={() => navigator.clipboard?.writeText(details)}
                className="px-4 py-2 text-xs rounded border border-white/10 hover:bg-white/5 disabled:opacity-30 flex items-center gap-2"><Copy className="w-3.5 h-3.5" /> Copy details</button>
              <button disabled={!modal.done} onClick={download}
                className="px-4 py-2 text-xs rounded border border-white/10 hover:bg-white/5 disabled:opacity-30 flex items-center gap-2"><Download className="w-3.5 h-3.5" /> Download</button>
              <button disabled={!modal.done} onClick={() => setModal(null)}
                className="px-6 py-2 text-sm font-bold rounded bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-30">Done</button>
            </div>
          </div>
        </div>
      )}

      <style dangerouslySetInnerHTML={{ __html: `
        .panel { background: rgba(255,255,255,0.025); border: 1px solid rgba(255,255,255,0.08); border-radius: 12px; overflow: hidden; box-shadow: 0 10px 40px rgba(0,0,0,.4); }
        .custom-scrollbar::-webkit-scrollbar { width: 6px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #27272f; border-radius: 4px; }
        .ticker-track { animation: ticker 40s linear infinite; }
        @keyframes ticker { from { transform: translateX(0); } to { transform: translateX(-50%); } }
      ` }} />
    </div>
  );
}

function PanelHeader({ icon, title, badge }) {
  return (
    <div className="px-4 py-3 border-b border-white/10 bg-white/[0.02] flex justify-between items-center">
      <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">{icon}{title}</h2>
      {badge}
    </div>
  );
}

function Mini({ label, value, accent }) {
  return (
    <div className="bg-black p-3 rounded border border-white/10">
      <div className="text-[#8a8f9a]">{label}</div>
      <div className={accent ? 'text-red-400 font-bold' : 'text-slate-200'}>{value}</div>
    </div>
  );
}

function Row({ k, v, icon }) {
  return (
    <div className="flex justify-between gap-2">
      <span className="text-[#8a8f9a]">{k}</span>
      <span className="text-slate-100 flex items-center gap-1">{icon}{v}</span>
    </div>
  );
}

function SectionHead({ title }) {
  return (
    <div className="flex items-end justify-between gap-6">
      <h3 className="text-white text-4xl md:text-6xl font-medium max-w-4xl leading-tight">{title}</h3>
      <a href="#terminal" className="hidden md:block text-white underline underline-offset-4 whitespace-nowrap">View all</a>
    </div>
  );
}