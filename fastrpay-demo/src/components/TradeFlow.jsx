import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Play, StepForward, RotateCcw, ArrowRight, Check, X, Copy, Gavel, LineChart, Plug, Loader2, Wifi, WifiOff } from 'lucide-react';
import { BANKS, START_CASH } from '../lib/banks.js';
import { TX_TYPES, SCENARIOS, STEPS, buildTrade, balances, stepInfo } from '../lib/flow.js';
import { UMI, displayPath, simulateResponse } from '../umi/requests.js';
import { callUmi, umiHealth, umiConfig } from '../umi/client.js';
import LiveAnimation from './LiveAnimation.jsx';
import { Card, BankBadge, Seg, Pill, Field, inputCls, inr, num, statusTone } from './ui.jsx';

const FIRST_BLOCK = 1042;
const freshRun = () => ({ done: 0, active: null, failStep: null, failReason: null, auto: false, view: 0, logs: [], calls: {} });

export default function TradeFlow({ pricing, goPricing, umi, setUmi }) {
  const [cfg, setCfg] = useState({ type: 'SELL', makerId: 'HDFC', cptyId: 'HSBC', units: 1000, scenario: 'settle' });
  const [nonce, setNonce] = useState(0);
  const trade = useMemo(() => buildTrade(cfg, pricing, Math.random), [cfg, pricing, nonce]); // eslint-disable-line react-hooks/exhaustive-deps
  const [run, setRun] = useState(freshRun);
  const live = umi.mode === 'live';

  // the running step reads these through refs so a re-render never re-sends a call
  const ctx = useRef({ trade, pricing, umi });
  ctx.current = { trade, pricing, umi };

  // a new trade or a mode switch starts a fresh run, in the same render (no stale frame)
  const [runKey, setRunKey] = useState({ trade, mode: umi.mode });
  const autoNext = useRef(false); // "Run again" asks for a new trade that starts running at once
  if (runKey.trade !== trade || runKey.mode !== umi.mode) {
    setRunKey({ trade, mode: umi.mode });
    setRun({ ...freshRun(), auto: autoNext.current });
    autoNext.current = false;
  }

  const set = (patch) => setCfg((c) => {
    const next = { ...c, ...patch };
    // picking the counterparty's bank as maker swaps the two
    if (next.makerId === next.cptyId) next.cptyId = c.makerId !== next.makerId ? c.makerId : BANKS.find((b) => b.id !== next.makerId).id;
    return next;
  });

  const failed = run.failStep !== null;
  const start = useCallback(() => {
    setRun((r) => (r.active !== null || r.done >= STEPS.length || r.failStep !== null ? r : { ...r, active: r.done, view: r.done }));
  }, []);

  // run one step: animation time and the UMI call(s) in parallel; finish when both are done
  useEffect(() => {
    if (run.active === null) return undefined;
    const i = run.active;
    const { trade: t, pricing: pr, umi: u } = ctx.current;
    const info = stepInfo(i, t, pr);
    const isLive = u.mode === 'live';
    let cancelled = false;
    setRun((r) => ({ ...r, calls: { ...r.calls, [i]: 'pending' } }));

    const calls = (async () => {
      const out = [];
      for (const rq of info.requests) {
        if (!isLive) {
          out.push({ rq, source: 'sim', res: { ok: true, upstreamStatus: 200, ms: null, path: displayPath(rq), data: simulateResponse(rq, i, t, FIRST_BLOCK + i) } });
        } else {
          out.push({ rq, source: 'live', res: await callUmi(rq) });
        }
      }
      return out;
    })();

    Promise.all([new Promise((res) => setTimeout(res, STEPS[i].ms)), calls]).then(([, results]) => {
      if (cancelled) return;
      const apiErr = results.some((c) => !c.res.ok);
      const stop = apiErr && !u.fallback;
      const callLogs = results.map((c) => `[umi→${c.rq.org}] POST /${c.rq.endpoint}/${c.rq.id} → ${c.source === 'sim'
        ? 'simulated 200 SUCCESS'
        : c.res.ok ? `${c.res.upstreamStatus} ${c.res.data?.status ?? ''} (${c.res.ms} ms)` : `FAILED ${c.res.upstreamStatus ?? ''} ${c.res.error ?? ''}`.replace(/\s+/g, ' ')}`);
      if (!info.requests.length && info.skipReason) callLogs.push(`[umi]     ${info.skipReason}`);
      if (apiErr && !stop) callLogs.push('[demo]    UMI call failed. Continuing with the simulated result (fallback is on).');
      const scenarioFail = i === 3 && !t.ok;
      setRun((r) => ({
        ...r,
        active: null,
        done: stop ? i : i + 1,
        failStep: stop || scenarioFail ? i : null,
        failReason: stop ? 'api' : scenarioFail ? t.outcome : null,
        auto: stop || scenarioFail ? false : r.auto,
        calls: { ...r.calls, [i]: results },
        logs: [...r.logs, { step: i, lines: [...callLogs, ...(stop ? ['[demo]    Flow stopped: UMI call failed and fallback is off.'] : info.logs)] }],
      }));
    });
    return () => { cancelled = true; };
  }, [run.active]);

  // auto-advance for "Run full flow"
  useEffect(() => {
    if (!run.auto || run.active !== null) return undefined;
    if (run.done >= STEPS.length || failed) {
      setRun((r) => ({ ...r, auto: false }));
      return undefined;
    }
    const t = setTimeout(start, 450);
    return () => clearTimeout(t);
  }, [run.auto, run.active, run.done, failed, start]);

  const runAll = () => {
    if (run.done >= STEPS.length || failed) {
      // fresh IDs, so a live sandbox never sees the same transaction twice
      autoNext.current = true;
      setNonce((n) => n + 1);
    } else setRun((r) => ({ ...r, auto: true }));
  };
  const reset = () => setNonce((n) => n + 1);

  const view = run.view;
  const info = stepInfo(view, trade, pricing);
  const apiFail = run.failReason === 'api' && view === run.failStep;
  const phase = view === run.active ? 'running' : view < run.done && !apiFail ? 'done' : 'idle';
  const bal = balances(trade, run.done);
  const complete = run.done >= STEPS.length;
  const busy = run.active !== null || run.auto;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight">DvP lifecycle</h1>
          <p className="mt-1 text-sm text-muted">Pick a transaction type and two banks, then follow the T2BOND token and its wCBDC payment through six UMI API calls.
            <span className="ml-2">{live ? <Pill tone="green">Live UMI sandbox</Pill> : <Pill tone="gray">Simulated</Pill>}</span></p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={reset} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-line text-sm text-[#d4d6dc] hover:bg-white/5"><RotateCcw className="w-4 h-4" />Reset</button>
          <button onClick={start} disabled={busy || complete || failed}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-brand/50 text-sm text-[#d9c2ff] hover:bg-brand/10 disabled:opacity-40 disabled:cursor-not-allowed">
            <StepForward className="w-4 h-4" />{complete ? 'All steps done' : failed ? `Stopped at step ${run.failStep + 1}` : `Run step ${run.done + 1}`}
          </button>
          <button onClick={runAll} disabled={busy}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-black disabled:opacity-50" style={{ background: 'linear-gradient(90deg,#9945FF,#14F195)' }}>
            <Play className="w-4 h-4" />{complete || failed ? 'Run again' : run.auto ? 'Running…' : 'Run full flow'}
          </button>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-5">
        {/* LEFT: setup, UMI connection, ticket */}
        <aside className="lg:col-span-4 space-y-5">
          <Card title="Transaction setup">
            <div className="space-y-4">
              <Field label="Transaction type">
                <Seg value={cfg.type} onChange={(type) => set({ type })} disabled={busy}
                  options={Object.entries(TX_TYPES).map(([value, t]) => ({ value, label: t.label }))} />
              </Field>
              <p className="text-xs text-[#a3a7b0] -mt-1">{TX_TYPES[cfg.type].blurb}</p>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Maker · org1">
                  <select className={inputCls} value={cfg.makerId} disabled={busy} onChange={(e) => set({ makerId: e.target.value })}>
                    {BANKS.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </Field>
                <Field label="Counterparty · org2">
                  {cfg.type === 'BID' ? (
                    <div className={`${inputCls} text-muted`}>Best bidder</div>
                  ) : (
                    <select className={inputCls} value={cfg.cptyId} disabled={busy} onChange={(e) => set({ cptyId: e.target.value })}>
                      {BANKS.filter((b) => b.id !== cfg.makerId).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                  )}
                </Field>
              </div>
              <Field label="Units (face 100)">
                <input className={inputCls} type="number" min="1" step="100" value={cfg.units} disabled={busy}
                  onChange={(e) => set({ units: Math.max(1, Math.min(4000, Number(e.target.value) || 1)) })} />
              </Field>
              <Field label="CSE scenario">
                <Seg value={cfg.scenario} onChange={(scenario) => set({ scenario })} disabled={busy}
                  options={Object.entries(SCENARIOS).map(([value, s]) => ({ value, label: s.label }))} />
              </Field>
              <p className="text-[11px] text-muted -mt-1">{SCENARIOS[cfg.scenario].blurb}</p>
            </div>
          </Card>

          <UmiConnection umi={umi} setUmi={setUmi} disabled={busy} />

          <Card title="Trade ticket" right={<Pill tone={failed ? (run.failReason === 'aborted' ? 'amber' : 'red') : complete ? 'green' : run.done >= 1 ? 'amber' : 'gray'}>
            {failed ? (run.failReason === 'aborted' ? 'ABORTED' : run.failReason === 'api' ? 'API ERROR' : 'REJECTED') : complete ? 'SETTLED' : run.done >= 1 ? 'IN PROGRESS' : 'DRAFT'}</Pill>}>
            <div className="space-y-3">
              {trade.legs.map((l, i) => (
                <div key={i} className="rounded-xl border border-line bg-black/30 p-3">
                  <div className="flex items-center justify-between text-[11px] font-mono text-muted">
                    <span>{l.kind === 'asset' ? 'ASSET LEG · DRUNIX · SILT' : 'CASH LEG · wCBDC · SI13'}</span>
                    <span>Leg {String.fromCharCode(65 + i)}</span>
                  </div>
                  <div className="mt-1.5 flex items-baseline gap-2">
                    <span className="text-xl font-semibold text-white tabular">{l.kind === 'asset' ? num(l.units) : inr(l.amount)}</span>
                    <span className="text-sm text-[#a3a7b0]">{l.kind === 'asset' ? l.label : 'wCBDC'}</span>
                  </div>
                  {l.kind === 'asset' && <div className="text-[10px] font-mono text-muted truncate" title={l.assetId}>{l.assetId}</div>}
                  <div className="mt-2 flex items-center gap-2 text-xs text-[#d4d6dc]">
                    <BankBadge bank={l.from} size="sm" />{l.from.short}<ArrowRight className="w-3.5 h-3.5 text-muted" />{l.kind === 'asset' ? 'LockAsset' : 'Earmark'}<ArrowRight className="w-3.5 h-3.5 text-muted" /><BankBadge bank={l.to} size="sm" />{l.to.short}
                  </div>
                </div>
              ))}
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg border border-line px-3 py-2"><div className="text-muted">Unit price</div><div className="text-white font-mono">{trade.unitPrice.toFixed(3)}</div></div>
                <div className="rounded-lg border border-line px-3 py-2 min-w-0"><div className="text-muted">Txn ID</div><div className="text-white font-mono truncate" title={trade.txnId}>{trade.txnId}</div></div>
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
              <p className="mt-2 text-[11px] text-muted">Fair value {trade.p1.toFixed(3)}. Bids are signed intents; the CSE takes the best one to settlement.</p>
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
                const st = i === run.failStep ? 'fail' : i === run.active ? 'active' : i < run.done ? 'done' : 'todo';
                const locked = failed && i > run.failStep;
                return (
                  <li key={s.api} className="relative flex flex-col items-center text-center px-1">
                    {i > 0 && <span className={`hidden sm:block absolute top-5 right-1/2 w-full h-px ${i <= run.done ? 'bg-mint/50' : 'bg-white/10'}`} />}
                    <button onClick={() => setRun((r) => ({ ...r, view: i }))}
                      className={`relative z-10 w-10 h-10 rounded-full grid place-items-center text-sm font-semibold border-2 transition-all ${view === i ? 'ring-4 ring-white/10' : ''} ${
                        st === 'done' ? 'bg-mint text-black border-mint' : st === 'active' ? 'bg-brand text-white border-brand animate-pulse'
                          : st === 'fail' ? (run.failReason === 'aborted' ? 'bg-amber-400 text-black border-amber-400' : 'bg-red-500 text-white border-red-500') : 'bg-black/40 text-[#a3a7b0] border-white/15'} ${locked ? 'opacity-40' : ''}`}>
                      {st === 'done' ? <Check className="w-5 h-5" /> : st === 'fail' ? <X className="w-5 h-5" /> : i + 1}
                    </button>
                    <span className={`mt-2 text-xs font-semibold ${view === i ? 'text-white' : 'text-[#b5b8c0]'}`}>{s.api}</span>
                    <span className="text-[10px] text-muted leading-tight hidden sm:block">{s.title}</span>
                  </li>
                );
              })}
            </ol>
          </div>

          <LiveAnimation info={info} trade={trade} phase={phase} block={FIRST_BLOCK + view} ms={STEPS[view].ms} live={live} />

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
                  <ul className="space-y-1">{info.outputs.map((x) => {
                    const bad = view === 3 && !trade.ok;
                    return <li key={x} className={phase === 'done' ? (bad ? 'text-red-300' : 'text-mint') : 'text-[#8a8f9a]'}>{phase === 'done' ? (bad ? '✕' : '✓') : '·'} {x}</li>;
                  })}</ul>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-1.5">
                {info.statuses.map((s) => <Pill key={s} tone={phase === 'done' ? statusTone(s) : 'gray'}>● {s}</Pill>)}
              </div>
            </Card>
            <RequestPreview requests={info.requests} skipReason={info.skipReason} base={umi.config?.base} />
          </div>

          <ResponsePanel calls={run.calls[view]} info={info} live={live} apiFail={apiFail} />
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-5">
        <LedgerLog logs={run.logs} className="lg:col-span-7" />
        <Card title="Wallet balances" className="lg:col-span-5" right={<span className="text-[11px] text-muted font-mono">start {inr(START_CASH)} each</span>}>
          <table className="w-full text-sm tabular">
            <thead className="text-[10px] uppercase tracking-widest text-muted font-mono text-right">
              <tr><th className="text-left pb-2 font-medium">Bank</th><th className="pb-2 font-medium">wCBDC</th>{trade.assets.map((a) => <th key={a.key} className="pb-2 font-medium">{a.label}</th>)}</tr>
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
                    {trade.assets.map((a) => <td key={a.key} className="py-2.5 text-right font-mono text-white">{num(row[a.key])}</td>)}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-3 text-[11px] text-muted">{run.done < 2 ? 'T2BOND appears after ReqIssue (step 2).' : run.done < 4 ? 'Legs move only when the CSE commits (step 4): both together, or neither.'
            : failed && run.failStep === 3 ? (trade.outcome === 'aborted' ? 'Lock expired: ReleaseLock + ReleaseEarmark. Balances unchanged.' : 'Batch rejected: balances unchanged.') : 'Both legs settled atomically.'}</p>
        </Card>
      </div>
    </div>
  );
}

function UmiConnection({ umi, setUmi, disabled }) {
  const [checking, setChecking] = useState(false);
  const test = async () => {
    setChecking(true);
    const [health, config] = await Promise.all([umiHealth('org1'), umiConfig()]);
    setUmi((u) => ({ ...u, health, config: config.ok ? config : u.config }));
    setChecking(false);
  };
  // check reachability as soon as Live is chosen, so nobody starts a run against a dead sandbox
  const liveOn = umi.mode === 'live';
  useEffect(() => { if (liveOn) test(); }, [liveOn]); // eslint-disable-line react-hooks/exhaustive-deps
  const h = umi.health;
  return (
    <Card title="UMI connection" right={<Plug className="w-4 h-4 text-muted" />}>
      <div className="space-y-3">
        <Seg value={umi.mode} disabled={disabled} onChange={(mode) => setUmi((u) => ({ ...u, mode }))}
          options={[{ value: 'sim', label: 'Simulated' }, { value: 'live', label: 'Live UMI' }]} />
        <p className="text-[11px] text-muted">
          {umi.mode === 'live'
            ? 'Each step sends its real request to the UMI sandbox through this app\'s /api/umi relay. Maker = org1, counterparty = org2.'
            : 'Requests are built exactly as for the sandbox, but answered locally. Switch to Live UMI to send them.'}
        </p>
        <div className="rounded-lg border border-line bg-black/30 px-3 py-2 font-mono text-[11px] text-[#b5b8c0] break-all">
          {(umi.config?.base || UMI.displayBase)}/<span className="text-sky-300">{'{org}'}</span>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={test} disabled={checking} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-line text-xs text-[#d4d6dc] hover:bg-white/5 disabled:opacity-50">
            {checking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wifi className="w-3.5 h-3.5" />}Test connection
          </button>
          {h && (h.ok
            ? <Pill tone="green"><Wifi className="w-3 h-3" />UMI reachable · {h.upstreamStatus} · {h.ms} ms</Pill>
            : <Pill tone="red"><WifiOff className="w-3 h-3" />Not reachable{h.upstreamStatus ? ` · HTTP ${h.upstreamStatus}` : ''}{h.error ? ` · ${h.error}` : ''}</Pill>)}
        </div>
        {liveOn && h && !h.ok && (
          <p className="text-[11px] text-amber-300">The sandbox is not answering right now. Each call will wait for the timeout{umi.fallback ? ', then continue with the simulated result' : ' and the flow will stop'}. For a smooth demo, switch back to Simulated.</p>
        )}
        <label className="flex items-start gap-2 text-[11px] text-[#b5b8c0] cursor-pointer">
          <input type="checkbox" className="mt-0.5 accent-[#9945ff]" checked={umi.fallback} disabled={disabled}
            onChange={(e) => setUmi((u) => ({ ...u, fallback: e.target.checked }))} />
          If a live call fails, keep going with the simulated result (safe for presentations).
        </label>
      </div>
    </Card>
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

function Tabs({ items, value, onChange }) {
  if (items.length < 2) return null;
  return (
    <div className="flex gap-1 px-5 pt-3">
      {items.map((label, i) => (
        <button key={i} onClick={() => onChange(i)} className={`px-2.5 py-1 rounded-md text-[11px] ${value === i ? 'bg-white/10 text-white' : 'text-muted hover:text-white'}`}>{label}</button>
      ))}
    </div>
  );
}

function RequestPreview({ requests, skipReason, base }) {
  const [sel, setSel] = useState(0);
  const [copied, setCopied] = useState(false);
  const r = requests[Math.min(sel, requests.length - 1)];
  useEffect(() => setSel(0), [requests.length]);
  const html = useMemo(() => (r ? highlightJson(r.payload) : ''), [r]);
  const url = r ? `${base || UMI.displayBase}${displayPath(r)}` : '';
  const copy = () => {
    const curl = `curl -X POST '${url}' \\\n  -H 'Content-Type: application/json' \\\n  -H 'UseCase-Id: ${r.useCaseId}' \\\n  -d '${JSON.stringify(r.payload)}'`;
    navigator.clipboard?.writeText(curl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };
  return (
    <Card title="UMI request" bodyClass="p-0" right={r && <button onClick={copy} className="inline-flex items-center gap-1.5 text-[11px] text-muted hover:text-white"><Copy className="w-3.5 h-3.5" />{copied ? 'Copied' : 'Copy as cURL'}</button>}>
      {!r ? (
        <p className="px-5 py-4 text-xs text-[#b5b8c0]">{skipReason}</p>
      ) : (
        <>
          <Tabs items={requests.map((x) => x.label)} value={sel} onChange={setSel} />
          <div className="px-5 py-2 border-b border-line text-[11px] font-mono text-muted break-all"><span className="text-mint">POST</span> {url}</div>
          <div className="px-5 py-1.5 border-b border-line text-[10.5px] font-mono text-muted">Content-Type: application/json · UseCase-Id: {r.useCaseId}</div>
          <pre className="px-5 py-3 text-[11px] leading-relaxed font-mono text-[#d4d6dc] overflow-auto max-h-[300px] scroll-thin" dangerouslySetInnerHTML={{ __html: html }} />
        </>
      )}
    </Card>
  );
}

function ResponsePanel({ calls, info, live, apiFail }) {
  const [sel, setSel] = useState(0);
  useEffect(() => setSel(0), [calls]);
  let body;
  if (!info.requests.length) body = <p className="px-5 py-4 text-xs text-[#b5b8c0]">{info.skipReason}</p>;
  // calls can be a stale [] for one render while a new trade replaces an aborted one
  else if (!calls || (Array.isArray(calls) && !calls.length)) body = <p className="px-5 py-4 text-xs text-muted">Run this step to see the {live ? 'sandbox' : 'simulated'} response.</p>;
  else if (calls === 'pending') body = <p className="px-5 py-4 text-xs text-amber-300 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" />{live ? 'Waiting for the UMI sandbox…' : 'Simulating…'}</p>;
  else {
    const c = calls[Math.min(sel, calls.length - 1)];
    const r = c.res;
    body = (
      <>
        <Tabs items={calls.map((x) => x.rq.label)} value={sel} onChange={setSel} />
        <div className="px-5 py-2 border-b border-line flex flex-wrap items-center gap-2 text-[11px] font-mono">
          {c.source === 'sim' ? <Pill tone="gray">SIMULATED · 200</Pill> : r.ok ? <Pill tone="green">LIVE · {r.upstreamStatus} · {r.ms} ms</Pill> : <Pill tone="red">LIVE · {r.upstreamStatus ? `HTTP ${r.upstreamStatus}` : 'NO RESPONSE'}{r.ms ? ` · ${r.ms} ms` : ''}</Pill>}
          {c.source === 'live' && !r.ok && !apiFail && <Pill tone="amber">fallback: simulated result used</Pill>}
          <span className="text-muted break-all">{r.path || displayPath(c.rq)}</span>
        </div>
        <pre className="px-5 py-3 text-[11px] leading-relaxed font-mono text-[#d4d6dc] overflow-auto max-h-[260px] scroll-thin"
          dangerouslySetInnerHTML={{ __html: highlightJson(r.ok ? r.data : { error: r.error ?? 'request failed', upstreamStatus: r.upstreamStatus, body: r.data }) }} />
      </>
    );
  }
  return <Card title="UMI response" bodyClass="p-0" right={<span className="text-[11px] text-muted font-mono">{live ? 'via /api/umi' : 'local'}</span>}>{body}</Card>;
}

const logTone = (l) => (l.startsWith('audit') ? 'text-[#8a8f9a]' : l.startsWith('[drunix]') || l.startsWith('[cse→drunix]') ? 'text-sky-300'
  : l.startsWith('[wcbdc]') || l.startsWith('[cse→wcbdc]') ? 'text-mint' : l.startsWith('[dce]') ? 'text-[#c9a3ff]'
    : l.startsWith('[umi→') ? (l.includes('FAILED') ? 'text-red-300' : 'text-amber-200')
      : /REJECTED|not sent|FAILED|stopped/i.test(l) ? 'text-red-300' : /ABORTING|Release|expiry|fallback/i.test(l) ? 'text-amber-300' : 'text-[#d4d6dc]');

function LedgerLog({ logs, className }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [logs]);
  return (
    <Card title="UMI · CSE · Drunix · wCBDC log" className={className} bodyClass="p-0">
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
