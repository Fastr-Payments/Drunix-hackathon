import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Play, StepForward, RotateCcw, ArrowRight, Check, X, Copy, Gavel, LineChart } from 'lucide-react';
import { BANKS, START_CASH } from '../lib/banks.js';
import { TX_TYPES, STEPS, BOND1, BOND2, buildTrade, balances, stepInfo } from '../lib/flow.js';
import LiveAnimation from './LiveAnimation.jsx';
import { Card, BankBadge, Seg, Pill, Field, inputCls, inr, num, statusTone } from './ui.jsx';

const FIRST_BLOCK = 1042;
const freshRun = () => ({ done: 0, active: null, failed: false, auto: false, view: 0, logs: [] });

export default function TradeFlow({ pricing, goPricing }) {
  const [cfg, setCfg] = useState({ type: 'SELL', makerId: 'HDFC', cptyId: 'HSBC', units: 1000, faulty: 1 });
  const [nonce, setNonce] = useState(0);
  const trade = useMemo(() => buildTrade(cfg, pricing, Math.random), [cfg, pricing, nonce]); // eslint-disable-line react-hooks/exhaustive-deps
  const [run, setRun] = useState(freshRun);

  useEffect(() => setRun(freshRun()), [trade]);

  const set = (patch) => setCfg((c) => {
    const next = { ...c, ...patch };
    // picking the counterparty's bank as maker swaps the two
    if (next.makerId === next.cptyId) next.cptyId = c.makerId !== next.makerId ? c.makerId : BANKS.find((b) => b.id !== next.makerId).id;
    return next;
  });

  const start = useCallback(() => {
    setRun((r) => (r.active !== null || r.done >= STEPS.length || r.failed ? r : { ...r, active: r.done, view: r.done }));
  }, []);

  // finish the running step after its animation
  useEffect(() => {
    if (run.active === null) return undefined;
    const i = run.active;
    const t = setTimeout(() => {
      const info = stepInfo(i, trade, pricing);
      const failed = i === 3 && !trade.ok;
      setRun((r) => ({ ...r, active: null, done: i + 1, failed, auto: failed ? false : r.auto, logs: [...r.logs, { step: i, lines: info.logs }] }));
    }, STEPS[i].ms);
    return () => clearTimeout(t);
  }, [run.active, trade, pricing]);

  // auto-advance for "Run full flow"
  useEffect(() => {
    if (!run.auto || run.active !== null) return undefined;
    if (run.done >= STEPS.length || run.failed) {
      setRun((r) => ({ ...r, auto: false }));
      return undefined;
    }
    const t = setTimeout(start, 450);
    return () => clearTimeout(t);
  }, [run.auto, run.active, run.done, run.failed, start]);

  const runAll = () => {
    if (run.done >= STEPS.length || run.failed) {
      setRun({ ...freshRun(), auto: true });
    } else setRun((r) => ({ ...r, auto: true }));
  };
  const reset = () => setNonce((n) => n + 1);

  const view = run.view;
  const info = stepInfo(view, trade, pricing);
  const phase = view === run.active ? 'running' : view < run.done ? 'done' : 'idle';
  const bal = balances(trade, run.done);
  const complete = run.done >= STEPS.length;
  const busy = run.active !== null;
  const showBond2 = trade.type === 'SWAP';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight">DvP lifecycle: step by step</h1>
          <p className="mt-1 text-sm text-muted">Pick a transaction type and two banks, then follow the tokenized bond and its wCBDC payment through six API calls.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={reset} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-line text-sm text-[#d4d6dc] hover:bg-white/5"><RotateCcw className="w-4 h-4" />Reset</button>
          <button onClick={start} disabled={busy || run.auto || complete || run.failed}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-brand/50 text-sm text-[#d9c2ff] hover:bg-brand/10 disabled:opacity-40 disabled:cursor-not-allowed">
            <StepForward className="w-4 h-4" />{complete ? 'All steps done' : run.failed ? 'Stopped at step 4' : `Run step ${run.done + 1}`}
          </button>
          <button onClick={runAll} disabled={busy || run.auto}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-black disabled:opacity-50" style={{ background: 'linear-gradient(90deg,#9945FF,#14F195)' }}>
            <Play className="w-4 h-4" />{complete || run.failed ? 'Run again' : run.auto ? 'Running…' : 'Run full flow'}
          </button>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-5">
        {/* LEFT: configuration + ticket */}
        <aside className="lg:col-span-4 space-y-5">
          <Card title="Transaction setup">
            <div className="space-y-4">
              <Field label="Transaction type">
                <Seg value={cfg.type} onChange={(type) => set({ type })} disabled={busy || run.auto}
                  options={Object.entries(TX_TYPES).map(([value, t]) => ({ value, label: t.label }))} />
              </Field>
              <p className="text-xs text-[#a3a7b0] -mt-1">{TX_TYPES[cfg.type].blurb}</p>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Maker">
                  <select className={inputCls} value={cfg.makerId} disabled={busy || run.auto} onChange={(e) => set({ makerId: e.target.value })}>
                    {BANKS.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </Field>
                <Field label="Counterparty">
                  {cfg.type === 'BID' ? (
                    <div className={`${inputCls} text-muted`}>Best bidder</div>
                  ) : (
                    <select className={inputCls} value={cfg.cptyId} disabled={busy || run.auto} onChange={(e) => set({ cptyId: e.target.value })}>
                      {BANKS.filter((b) => b.id !== cfg.makerId).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                  )}
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Units (face 100)">
                  <input className={inputCls} type="number" min="1" step="100" value={cfg.units} disabled={busy || run.auto}
                    onChange={(e) => set({ units: Math.max(1, Math.min(4000, Number(e.target.value) || 1)) })} />
                </Field>
                <Field label="Faulty validators">
                  <Seg value={cfg.faulty} onChange={(faulty) => set({ faulty })} disabled={busy || run.auto}
                    options={[0, 1, 2].map((v) => ({ value: v, label: String(v) }))} />
                </Field>
              </div>
              <p className="text-[11px] text-muted -mt-1">4 bank validators, quorum 3. With 2 faulty nodes the batch is rejected at step 4 and nothing moves.</p>
            </div>
          </Card>

          <Card title="Trade ticket" right={<Pill tone={run.failed ? 'red' : complete ? 'green' : run.done >= 1 ? 'amber' : 'gray'}>{run.failed ? 'FAILED' : complete ? 'SETTLED' : run.done >= 1 ? 'IN PROGRESS' : 'DRAFT'}</Pill>}>
            <div className="space-y-3">
              {trade.legs.map((l, i) => (
                <div key={i} className="rounded-xl border border-line bg-black/30 p-3">
                  <div className="flex items-center justify-between text-[11px] font-mono text-muted">
                    <span>{l.kind === 'asset' ? 'DELIVERY · SILT' : 'PAYMENT · SI13'}</span>
                    <span>Leg {String.fromCharCode(65 + i)}</span>
                  </div>
                  <div className="mt-1.5 flex items-baseline gap-2">
                    <span className="text-xl font-semibold text-white tabular">{l.kind === 'asset' ? num(l.units) : inr(l.amount)}</span>
                    <span className="text-sm text-[#a3a7b0]">{l.kind === 'asset' ? l.asset : 'wCBDC'}</span>
                  </div>
                  <div className="mt-2 flex items-center gap-2 text-xs text-[#d4d6dc]">
                    <BankBadge bank={l.from} size="sm" />{l.from.short}<ArrowRight className="w-3.5 h-3.5 text-muted" />escrow<ArrowRight className="w-3.5 h-3.5 text-muted" /><BankBadge bank={l.to} size="sm" />{l.to.short}
                  </div>
                </div>
              ))}
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg border border-line px-3 py-2"><div className="text-muted">Unit price</div><div className="text-white font-mono">{trade.unitPrice.toFixed(3)}</div></div>
                <div className="rounded-lg border border-line px-3 py-2"><div className="text-muted">Txn ID</div><div className="text-white font-mono truncate">{trade.txnId}</div></div>
              </div>
              <button onClick={goPricing} className="w-full flex items-center justify-between gap-2 rounded-lg border border-brand/30 bg-brand/5 px-3 py-2 text-left text-xs hover:bg-brand/10">
                <span className="flex items-center gap-2 text-[#d9c2ff]"><LineChart className="w-4 h-4" />Vasicek fair value {trade.p1.toFixed(3)}{trade.type === 'SWAP' ? ` / ${trade.p2.toFixed(3)}` : ''}</span>
                <span className="text-muted">See pricing →</span>
              </button>
            </div>
          </Card>

          {trade.bids && (
            <Card title="Bid book" right={<Gavel className="w-4 h-4 text-muted" />}>
              <table className="w-full text-sm">
                <tbody>
                  {trade.bids.map((b, i) => (
                    <tr key={b.bank.id} className="border-b border-line last:border-0">
                      <td className="py-2"><span className="flex items-center gap-2"><BankBadge bank={b.bank} size="sm" />{b.bank.name}</span></td>
                      <td className="py-2 text-right font-mono text-white">{b.price.toFixed(3)}</td>
                      <td className="py-2 pl-3 text-right">{i === 0 ? <Pill tone="green">WINNER</Pill> : <span className="text-[11px] text-muted">{(b.price - trade.p1).toFixed(3)}</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-[11px] text-muted">Fair value {trade.p1.toFixed(3)}. Bids are signed intents; only the best one goes to settlement.</p>
            </Card>
          )}
        </aside>

        {/* RIGHT: stepper, animation, details */}
        <div className="lg:col-span-8 space-y-5">
          <div className="rounded-2xl border border-line bg-panel p-4 sm:p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="text-xs text-muted">Transaction type <span className="ml-2 font-mono text-white px-2 py-1 rounded-md border border-line bg-black/40">{trade.offer}</span></div>
              <div className="text-xs font-mono text-muted">{run.done}/6 complete</div>
            </div>
            <ol className="grid grid-cols-3 sm:grid-cols-6 gap-y-4">
              {STEPS.map((s, i) => {
                const isFail = run.failed && i === 3;
                const st = isFail ? 'fail' : i === run.active ? 'active' : i < run.done ? 'done' : 'todo';
                const locked = run.failed && i > 3;
                return (
                  <li key={s.api} className="relative flex flex-col items-center text-center px-1">
                    {i > 0 && <span className={`hidden sm:block absolute top-5 right-1/2 w-full h-px ${i <= run.done ? 'bg-mint/50' : 'bg-white/10'}`} />}
                    <button onClick={() => setRun((r) => ({ ...r, view: i }))}
                      className={`relative z-10 w-10 h-10 rounded-full grid place-items-center text-sm font-semibold border-2 transition-all ${view === i ? 'ring-4 ring-white/10' : ''} ${
                        st === 'done' ? 'bg-mint text-black border-mint' : st === 'active' ? 'bg-brand text-white border-brand animate-pulse'
                          : st === 'fail' ? 'bg-red-500 text-white border-red-500' : 'bg-black/40 text-[#a3a7b0] border-white/15'} ${locked ? 'opacity-40' : ''}`}>
                      {st === 'done' ? <Check className="w-5 h-5" /> : st === 'fail' ? <X className="w-5 h-5" /> : i + 1}
                    </button>
                    <span className={`mt-2 text-xs font-semibold ${view === i ? 'text-white' : 'text-[#b5b8c0]'}`}>{s.api}</span>
                    <span className="text-[10px] text-muted leading-tight hidden sm:block">{s.title}</span>
                  </li>
                );
              })}
            </ol>
          </div>

          <LiveAnimation info={info} trade={trade} phase={phase} block={FIRST_BLOCK + view} ms={STEPS[view].ms} />

          <div className="grid md:grid-cols-2 gap-5">
            <Card title={<span className="flex items-center gap-2"><span className="px-1.5 rounded bg-brand/30 text-[#d9c2ff] font-mono">{view + 1}</span>{STEPS[view].api}</span>}
              right={<span className="flex items-center gap-2 text-xs text-muted"><BankBadge bank={info.actor} size="sm" />{info.role}</span>}>
              <div className="rounded-xl border border-sky-400/20 bg-sky-400/5 p-3">
                <div className="text-sm font-semibold text-sky-300">{info.heading}</div>
                <p className="mt-1 text-xs text-[#b5b8c0] leading-relaxed">{info.desc}</p>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-4 text-xs">
                <div>
                  <div className="text-[10px] uppercase tracking-widest text-muted font-mono mb-1.5">Inputs</div>
                  <ul className="space-y-1 text-[#d4d6dc]">{info.inputs.map((x) => <li key={x}>→ {x}</li>)}</ul>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-widest text-muted font-mono mb-1.5">Outputs</div>
                  <ul className="space-y-1">{info.outputs.map((x) => <li key={x} className={phase === 'done' ? (run.failed && view === 3 ? 'text-red-300' : 'text-mint') : 'text-[#8a8f9a]'}>{phase === 'done' ? (run.failed && view === 3 ? '✕' : '✓') : '·'} {x}</li>)}</ul>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-1.5">
                {info.statuses.map((s) => <Pill key={s} tone={phase === 'done' ? statusTone(s) : 'gray'}>● {s}</Pill>)}
              </div>
            </Card>
            <RequestPreview step={STEPS[view]} request={info.request} />
          </div>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-5">
        <LedgerLog logs={run.logs} className="lg:col-span-7" />
        <Card title="Wallet balances" className="lg:col-span-5" right={<span className="text-[11px] text-muted font-mono">start {inr(START_CASH)} each</span>}>
          <table className="w-full text-sm tabular">
            <thead className="text-[10px] uppercase tracking-widest text-muted font-mono text-right">
              <tr><th className="text-left pb-2 font-medium">Bank</th><th className="pb-2 font-medium">wCBDC</th><th className="pb-2 font-medium">{BOND1.id}</th>{showBond2 && <th className="pb-2 font-medium">{BOND2.id}</th>}</tr>
            </thead>
            <tbody>
              {BANKS.map((b) => {
                const row = bal[b.id];
                const party = [trade.maker.id, trade.cpty.id].includes(b.id);
                const dc = row.cash - START_CASH;
                return (
                  <tr key={b.id} className={`border-t border-line ${party ? '' : 'opacity-50'}`}>
                    <td className="py-2.5"><span className="flex items-center gap-2"><BankBadge bank={b} size="sm" /><span className="text-white">{b.short}</span></span></td>
                    <td className="py-2.5 text-right font-mono text-white">{num(row.cash)}{dc !== 0 && <div className={`text-[10px] ${dc > 0 ? 'text-mint' : 'text-red-300'}`}>{dc > 0 ? '+' : ''}{num(dc)}</div>}</td>
                    <td className="py-2.5 text-right font-mono text-white">{num(row[BOND1.id])}</td>
                    {showBond2 && <td className="py-2.5 text-right font-mono text-white">{num(row[BOND2.id])}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-3 text-[11px] text-muted">{run.done < 2 ? 'Bonds appear after ReqIssue (step 2).' : run.done < 4 ? 'Legs move only at ReqSettle (step 4): both together, or neither.' : run.failed ? 'Settlement rejected: balances unchanged.' : 'Both legs settled atomically.'}</p>
        </Card>
      </div>
    </div>
  );
}

function highlightJson(obj) {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return esc(JSON.stringify(obj, null, 2)).replace(
    /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?)/g,
    (m, str, colon, lit, n) => {
      if (str) return colon ? `<span class="text-sky-300">${str}</span>${colon}` : `<span class="text-amber-200">${str}</span>`;
      if (lit) return `<span class="text-[#c9a3ff]">${lit}</span>`;
      return `<span class="text-mint">${n}</span>`;
    },
  );
}

function RequestPreview({ step, request }) {
  const [copied, setCopied] = useState(false);
  const html = useMemo(() => highlightJson(request), [request]);
  const copy = () => {
    navigator.clipboard?.writeText(JSON.stringify(request, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };
  return (
    <Card title="Request preview" bodyClass="p-0" right={<button onClick={copy} className="inline-flex items-center gap-1.5 text-[11px] text-muted hover:text-white"><Copy className="w-3.5 h-3.5" />{copied ? 'Copied' : 'Copy'}</button>}>
      <div className="px-5 py-2 border-b border-line text-[11px] font-mono text-muted"><span className="text-mint">POST</span> {step.path}</div>
      <pre className="px-5 py-3 text-[11px] leading-relaxed font-mono text-[#d4d6dc] overflow-auto max-h-[300px] scroll-thin" dangerouslySetInnerHTML={{ __html: html }} />
    </Card>
  );
}

const logTone = (l) => (l.startsWith('audit') ? 'text-[#8a8f9a]' : l.startsWith('[chain]') ? 'text-sky-300' : l.startsWith('[wcbdc]') ? 'text-mint'
  : l.startsWith('[bft]') ? 'text-[#c9a3ff]' : l.includes('REJECTED') || l.includes('nothing') ? 'text-red-300' : l.startsWith('[bid]') ? 'text-amber-200' : 'text-[#d4d6dc]');

function LedgerLog({ logs, className }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [logs]);
  return (
    <Card title="Ledger & engine log" className={className} bodyClass="p-0">
      <div ref={ref} className="h-[300px] overflow-auto scroll-thin bg-black/50 px-5 py-4 font-mono text-[11.5px] leading-relaxed rounded-b-2xl">
        {logs.length === 0 && <div className="text-muted">$ waiting for the first API call…</div>}
        {logs.map((g) => (
          <div key={g.step} className="mb-2">
            <div className="text-muted">── {g.step + 1}. {STEPS[g.step].api} ──</div>
            {g.lines.map((l, k) => <div key={k} className={`whitespace-pre-wrap ${logTone(l)}`}>{l}</div>)}
          </div>
        ))}
        {logs.length > 0 && <span className="caret" />}
      </div>
    </Card>
  );
}
