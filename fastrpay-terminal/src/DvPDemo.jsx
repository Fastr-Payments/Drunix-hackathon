import React, { useState, useRef, useEffect } from 'react';
import { ArrowRight, Check, Loader2, Plus, Minus } from 'lucide-react';

const PARTIES = [
  { id: 'maker', name: 'Marketplace / UMI', role: 'Maker', tag: 'Defines the terms',
    body: 'Defines what changes hands, the two counterparties, the expiry, and who can settle. Runs KYC / risk approval, then hands the signed intents to the FastrPay CSE. The demo treasury submits the trade and covers its fees.',
    note: 'Wallet created on run' },
  { id: 'seller', name: 'Seller · Party A', role: 'Seller', tag: 'Delivers 100 DIGIT',
    body: 'Holds the tokenized UK Gilt (DIGIT). Signs an intent, then moves the asset into Drunix escrow with a standard transfer. The buyer has not received it yet.',
    note: 'Receives 10,000 GBP (wCBDC)' },
  { id: 'buyer', name: 'Buyer · Party B', role: 'Buyer', tag: 'Pays £10,000 wCBDC',
    body: 'Signs an intent and has the cash earmarked on the wCBDC platform. With both legs funded, the trade is ready to settle.',
    note: 'Receives 100 DIGIT' },
  { id: 'authority', name: 'FastrPay CSE', role: 'Settlement authority', tag: 'Settles both legs',
    body: 'Validates and batches the intents (BFT commitment), commits the decision with proof, then instructs wCBDC to debit and Drunix to transfer in a single atomic exchange.',
    note: 'Drunix + wCBDC' },
];

const STEPS = [
  { actor: 'Demo setup', title: 'Create the parties', body: 'Generate four fresh demo identities. No wallet connection needed.' },
  { actor: 'Demo treasury', title: 'Prepare test assets', body: 'Issue 250 DIGIT to the seller and £25,000 wCBDC to the buyer. The treasury sponsors every fee.' },
  { actor: 'Maker · Marketplace / UMI submits', title: 'Record the trade', body: 'KYC / risk approval, then record the agreed amounts, parties, authority and one-hour expiry. Create an escrow for each leg.' },
  { actor: 'Seller · Party A', title: 'Deposit the asset', body: 'LockAsset(batchId, expiry) on Drunix. Commit event: LOCKED. The seller has sent 100 DIGIT to asset escrow.' },
  { actor: 'Buyer · Party B', title: 'Deposit the payment', body: 'Earmark(batchId, amount) on the wCBDC platform, then Earmark ACK. With both legs funded, the trade is ready to settle.' },
  { actor: 'Settlement authority · FastrPay CSE', title: 'Settle atomically', body: 'Commit decision + proof, Debit(batchId, proof), SettleLeg(proof) → TRANSFERRED. Both legs and both escrows close together.' },
];

export default function DvPDemo() {
  const [party, setParty] = useState('maker');
  const [open, setOpen] = useState(0);
  const [done, setDone] = useState(0);
  const [running, setRunning] = useState(false);
  const timer = useRef(null);

  const funded = done >= 5 ? 2 : done >= 4 ? 1 : 0;
  const settled = done >= 6;
  const p = PARTIES.find((x) => x.id === party);

  const run = () => {
    if (running) return;
    setDone(0); setRunning(true); setOpen(0);
    let i = 0;
    const tick = () => {
      i += 1; setDone(i); setOpen(Math.min(i, 5));
      if (i < STEPS.length) timer.current = setTimeout(tick, 900); else setRunning(false);
    };
    timer.current = setTimeout(tick, 600);
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  const legState = (idx) => {
    if (settled) return 'Settled';
    if (idx === 0) return done >= 4 ? 'In escrow' : done >= 2 ? 'Ready to fund' : 'Awaiting trade';
    return done >= 5 ? 'In escrow' : done >= 3 ? 'Ready to fund' : 'Awaiting trade';
  };

  const Leg = ({ idx, label, amount, unit, from, to, name, escrowed }) => (
    <div className="rounded-3xl border border-white/10 bg-[#0b0b0d] p-6">
      <div className="flex items-center justify-between text-sm text-[#8a8f9a]">
        <span>{label} <span className="text-white/30">/ Leg {idx ? 'B' : 'A'}</span></span>
        <span className={`px-3 py-1 rounded-full border text-xs ${legState(idx) === 'Settled' ? 'border-[#14F195]/50 text-[#14F195]' : legState(idx) === 'In escrow' ? 'border-[#9945FF]/50 text-[#c9a3ff]' : 'border-white/10'}`}>{legState(idx)}</span>
      </div>
      <div className="mt-6 flex items-baseline gap-3">
        <span className="text-6xl font-medium text-white">{amount}</span>
        <span className="text-xl text-[#9a9aa5]">{unit}</span>
      </div>
      <div className="mt-2 text-sm text-[#8a8f9a]">{escrowed ? amount : 0} / {amount} {unit}</div>
      <div className="mt-6 flex items-center gap-3 text-sm text-white">
        <span>{from}</span><ArrowRight className="w-4 h-4 text-[#8a8f9a]" /><span>Escrow</span><ArrowRight className="w-4 h-4 text-[#8a8f9a]" /><span>{to}</span>
      </div>
      <div className="mt-4 text-xs text-[#8a8f9a]">{name}</div>
    </div>
  );

  return (
    <>
      {/* HERO */}
      <section id="top" className="relative overflow-hidden px-6 md:px-[50px] pt-24 pb-20 border-b border-white/10">
        <div className="absolute inset-0 pointer-events-none"
          style={{ background: 'radial-gradient(ellipse 55% 60% at 85% 10%, rgba(110,40,200,0.45), transparent 70%), radial-gradient(ellipse 40% 30% at 90% 100%, rgba(20,241,149,0.18), transparent 70%)' }} />
        <div className="relative max-w-5xl">
          <div className="flex items-center gap-3 text-sm text-[#9a9aa5]">
            <span>Delivery versus Payment</span>
            <span className="px-3 py-1 rounded-full border border-white/10 text-[#14F195]">Drunix · wCBDC</span>
          </div>
          <h2 className="mt-8 text-white text-6xl md:text-8xl font-medium tracking-tight leading-[1.02]">Two sides.<br /><span className="font-light">One settlement.</span></h2>
          <p className="mt-8 max-w-xl text-xl text-[#a0a0aa]">Follow an asset and its payment from two wallets, through escrow, to one atomic exchange.</p>
          <div className="mt-10 flex flex-wrap items-center gap-5">
            <button onClick={() => { document.getElementById('flow')?.scrollIntoView({ behavior: 'smooth' }); run(); }}
              className="px-8 py-4 rounded-full text-black font-semibold" style={{ background: 'linear-gradient(90deg,#9945FF,#14F195)' }}>Run the FastrPay demo</button>
            <span className="text-sm text-[#8a8f9a]">No wallet needed · Test assets only · Fees covered</span>
          </div>
        </div>
      </section>

      {/* PARTIES */}
      <section className="px-6 md:px-[50px] py-24">
        <h3 className="text-white text-4xl md:text-5xl font-medium">Meet the four parties</h3>
        <p className="mt-3 text-[#8a8f9a]">Select a party to explore its role</p>
        <div className="mt-10 grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 grid gap-3">
            {PARTIES.map((x) => (
              <button key={x.id} onClick={() => setParty(x.id)}
                className={`text-left rounded-2xl border p-5 transition-colors ${party === x.id ? 'border-[#9945FF] bg-[#9945FF]/10' : 'border-white/10 bg-[#0b0b0d] hover:bg-white/5'}`}>
                <div className="text-white text-lg font-medium">{x.role}</div>
                <div className="text-sm text-[#8a8f9a]">{x.name}</div>
                <div className="text-sm text-[#c9c9d2] mt-1">{x.tag}</div>
              </button>
            ))}
          </div>
          <div className="lg:col-span-7 rounded-3xl border border-white/10 bg-[#0b0b0d] p-8">
            <div className="text-white text-3xl font-medium">{p.role}<span className="text-[#8a8f9a]">.</span></div>
            <p className="mt-5 text-[#c9c9d2] leading-relaxed">{p.body}</p>
            <div className="mt-8 inline-block px-4 py-2 rounded-full border border-white/10 text-sm text-[#14F195]">{p.note}</div>
          </div>
        </div>
      </section>

      {/* TRADE TICKET */}
      <section className="px-6 md:px-[50px] py-24 border-t border-white/10">
        <h3 className="text-white text-4xl md:text-5xl font-medium">Trade ticket</h3>
        <p className="mt-3 text-[#8a8f9a]">{settled ? 'Settled atomically' : running ? 'Settling…' : 'Ready when you are'}</p>
        <div className="mt-10 grid md:grid-cols-2 gap-5">
          <Leg idx={0} label="Delivery" amount="100" unit="DIGIT" from="Seller" to="Buyer" name="Demo tokenized UK Gilt" escrowed={done >= 4} />
          <Leg idx={1} label="Payment" amount="10,000" unit="GBP" from="Buyer" to="Seller" name="Demo wCBDC cash leg" escrowed={done >= 5} />
        </div>
        <div className="mt-6 rounded-3xl border border-white/10 bg-[#0b0b0d] p-8 grid md:grid-cols-12 gap-8">
          <div className="md:col-span-6">
            <div className="text-white text-2xl font-medium">Both legs settle. Or neither does.</div>
            <p className="mt-3 text-[#9a9aa5]">Once both deposits are in escrow, the authority exchanges them in a single transaction. Both transfers succeed together or both revert.</p>
          </div>
          <div className="md:col-span-6 grid grid-cols-3 gap-4 text-sm">
            <div><div className="text-3xl text-white">{funded}/2</div><div className="text-[#8a8f9a]">legs funded</div></div>
            <div><div className="text-3xl text-white">60 min</div><div className="text-[#8a8f9a]">Settlement window</div></div>
            <div><div className="text-3xl text-white">£0</div><div className="text-[#8a8f9a]">Your fees · Treasury pays</div></div>
          </div>
        </div>
        <div className="mt-6 rounded-3xl border border-white/10 bg-[#0b0b0d] p-6 overflow-x-auto">
          <div className="text-white font-medium mb-4">Wallet balances <span className="text-[#8a8f9a] font-normal text-sm">{done >= 2 ? '' : 'Populated after token setup'}</span></div>
          <table className="w-full text-sm font-mono">
            <thead className="text-[#8a8f9a] text-left"><tr><th className="py-2">Party</th><th>DIGIT</th><th>GBP (wCBDC)</th></tr></thead>
            <tbody className="text-white">
              {[['Seller · Party A', 250, 0], ['Buyer · Party B', 0, 25000]].map(([n, d, g], i) => {
                const dv = done < 2 ? '—' : settled ? (i === 0 ? 150 : 100) : (i === 0 && done >= 4 ? 150 : d);
                const gv = done < 2 ? '—' : settled ? (i === 0 ? 10000 : 15000) : (i === 1 && done >= 5 ? 15000 : g);
                return <tr key={n} className="border-t border-white/5"><td className="py-3">{n}</td><td>{dv}</td><td>{typeof gv === 'number' ? gv.toLocaleString('en-US') : gv}</td></tr>;
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* FLOW */}
      <section id="flow" className="px-6 md:px-[50px] py-24 border-t border-white/10">
        <div className="flex items-end justify-between gap-6">
          <div>
            <h3 className="text-white text-4xl md:text-5xl font-medium">The settlement flow</h3>
            <p className="mt-3 text-[#8a8f9a]">{done} / 6</p>
          </div>
          <button onClick={run} disabled={running}
            className="px-6 py-3 rounded-full text-black font-semibold disabled:opacity-50" style={{ background: 'linear-gradient(90deg,#9945FF,#14F195)' }}>
            {running ? 'Running…' : done >= 6 ? 'Run again' : 'Run all 6 steps'}
          </button>
        </div>
        <div className="mt-10 divide-y divide-white/10 border-y border-white/10">
          {STEPS.map((s, i) => {
            const state = i < done ? 'done' : running && i === done ? 'active' : 'wait';
            return (
              <div key={s.title}>
                <button onClick={() => setOpen(open === i ? -1 : i)} className="w-full flex items-center gap-6 py-6 text-left">
                  <span className="font-mono text-[#8a8f9a] w-8">0{i + 1}</span>
                  <span className="flex-1">
                    <span className="block text-white text-2xl">{s.title}</span>
                    <span className="block text-sm text-[#8a8f9a] mt-1">{s.actor}</span>
                  </span>
                  <span className="text-sm text-[#8a8f9a] flex items-center gap-2">
                    {state === 'done' ? <><Check className="w-4 h-4 text-[#14F195]" />done</> : state === 'active' ? <><Loader2 className="w-4 h-4 animate-spin text-[#9945FF]" />running</> : 'waiting'}
                  </span>
                  {open === i ? <Minus className="w-5 h-5 text-[#8a8f9a]" /> : <Plus className="w-5 h-5 text-[#8a8f9a]" />}
                </button>
                {open === i && <p className="pb-6 pl-14 max-w-3xl text-[#a0a0aa]">{s.body}</p>}
              </div>
            );
          })}
        </div>
        <p className="mt-4 text-sm text-[#8a8f9a]">One click runs all six steps. Select a step to preview the ticket at that point.</p>
      </section>

      {/* ACCOUNTS */}
      <section className="px-6 md:px-[50px] py-24 border-t border-white/10">
        <h3 className="text-white text-4xl md:text-5xl font-medium">Ledger accounts &amp; trade details</h3>
        <div className="mt-8 grid md:grid-cols-2 gap-5">
          <div className="rounded-3xl border border-white/10 bg-[#0b0b0d] p-6 font-mono text-sm space-y-3">
            <div className="flex justify-between"><span className="text-[#8a8f9a]">DvP program</span><span className="text-white">drnx…fp01</span></div>
            <div className="flex justify-between"><span className="text-[#8a8f9a]">Trade reference</span><span className="text-white">{done >= 3 ? 'FST-DRNX-4821937' : '—'}</span></div>
            <div className="flex justify-between"><span className="text-[#8a8f9a]">Asset escrow</span><span className="text-white">{done >= 3 ? 'esc_A…9c2e' : '—'}</span></div>
            <div className="flex justify-between"><span className="text-[#8a8f9a]">Payment escrow</span><span className="text-white">{done >= 3 ? 'esc_B…71d0' : '—'}</span></div>
            <div className="flex justify-between"><span className="text-[#8a8f9a]">Expiry</span><span className="text-white">{done >= 3 ? '+60 min' : '—'}</span></div>
          </div>
          <div className="rounded-3xl border border-white/10 bg-[#0b0b0d] p-6">
            <div className="text-white text-xl font-medium">A normal transfer on each side.</div>
            <p className="mt-3 text-[#9a9aa5]">Each party funds its escrow with a standard transfer. The settlement authority exchanges both legs together. In this demo, all parties are created for you and the treasury pays transaction fees.</p>
          </div>
        </div>
        <p className="mt-6 text-xs text-[#8a8f9a]">Simulated FastrPay demo. DIGIT and wCBDC amounts here are demo values with no real-world value.</p>
      </section>
    </>
  );
}
