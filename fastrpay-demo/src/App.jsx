import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, LineChart, Terminal } from 'lucide-react';
import { DEFAULT_PARAMS, computeAll, monteCarloZCB } from './lib/quant.js';
import TradeFlow from './components/TradeFlow.jsx';
import BondPricing from './components/BondPricing.jsx';
import TerminalReplay from './components/TerminalReplay.jsx';
import { Logo } from './components/ui.jsx';

const TABS = [
  { id: 'flow', label: 'Trade Flow', icon: ArrowLeftRight },
  { id: 'pricing', label: 'Bond Pricing', icon: LineChart },
  { id: 'terminal', label: 'Engine Terminal', icon: Terminal },
];

export default function App() {
  const tabFromHash = () => (TABS.some((t) => `#${t.id}` === window.location.hash) ? window.location.hash.slice(1) : 'flow');
  const [tab, setTab] = useState(tabFromHash);
  useEffect(() => {
    const onHash = () => setTab(tabFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const [params, setParams] = useState(DEFAULT_PARAMS);
  const pricing = useMemo(() => computeAll(params), [params]);
  const [mc, setMc] = useState(null);
  // UMI connection: Simulated (default) or Live through /api/umi. Kept here so it survives tab switches.
  const [umi, setUmi] = useState({ mode: 'sim', fallback: true, health: null, config: null });

  // Monte Carlo check (100,000 paths) runs after the inputs settle, off the first paint.
  useEffect(() => {
    setMc(null);
    const t = setTimeout(() => setMc(monteCarloZCB({ r0: pricing.r0, a: params.a, b: pricing.b, sigma: params.sigma })), 350);
    return () => clearTimeout(t);
  }, [pricing.r0, pricing.b, params.a, params.sigma]);

  const go = (id) => {
    setTab(id);
    window.history.replaceState(null, '', `#${id}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex flex-col">
      <header className="sticky top-0 z-40 border-b border-line bg-ink/90 backdrop-blur">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Logo className="w-9 h-9" />
            <div className="leading-tight">
              <div className="text-white font-semibold tracking-[0.14em]">FASTRPAY</div>
              <div className="text-[10px] text-muted font-mono tracking-wider">TOKENIZED BOND · DvP DEMO</div>
            </div>
            <span className="hidden sm:inline-flex ml-2 px-2.5 py-1 rounded-full border border-mint/30 bg-mint/10 text-[10px] font-bold tracking-widest text-mint">SANDBOX</span>
          </div>
          <nav className="flex gap-1 p-1 rounded-xl border border-line bg-white/[0.02]">
            {TABS.map(({ id, label, icon: Icon }) => (
              <button key={id} onClick={() => go(id)}
                className={`flex items-center gap-2 px-3 sm:px-4 py-2 rounded-lg text-sm transition-colors ${tab === id ? 'bg-white text-black font-medium' : 'text-[#b5b8c0] hover:text-white hover:bg-white/5'}`}>
                <Icon className="w-4 h-4" /><span className="hidden md:inline">{label}</span>
              </button>
            ))}
          </nav>
          <div className="hidden lg:flex items-center gap-2 text-[11px] font-mono">
            <span className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border ${umi.mode === 'live' ? 'border-mint/40 text-mint' : 'border-line text-[#b5b8c0]'}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${umi.mode === 'live' ? 'bg-mint animate-pulse' : 'bg-[#6b7080]'}`} />UMI · {umi.mode === 'live' ? 'live' : 'simulated'}
            </span>
            <span className="px-2.5 py-1 rounded-full border border-line text-sky-300">Drunix · wCBDC</span>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1400px] w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {tab === 'flow' && <TradeFlow pricing={pricing} goPricing={() => go('pricing')} umi={umi} setUmi={setUmi} />}
        {tab === 'pricing' && <BondPricing pricing={pricing} setParams={setParams} mc={mc} />}
        {tab === 'terminal' && <TerminalReplay pricing={pricing} mc={mc} />}
      </main>

      <footer className="border-t border-line">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-5 flex flex-wrap items-center justify-between gap-3 text-[11px] text-muted">
          <span>Simulated demo with dummy numbers. Bank names are illustrative participants only; no affiliation or endorsement implied.</span>
          <span className="font-mono">Kalman → Vasicek → bond price → ES/LTV → chain oracle → BFT DvP → collateral</span>
        </div>
      </footer>
    </div>
  );
}
