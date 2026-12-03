import React from 'react';
import { Store, Workflow, Blocks, FileText, Coins, Wallet, Receipt, CircleCheck, ShieldCheck, ShieldOff } from 'lucide-react';
import { BANKS } from '../lib/banks.js';
import { BankBadge, Pill } from './ui.jsx';

const ICONS = { umi: Store, cse: Workflow, ledger: Blocks, offer: FileText, token: Coins, wallet: Wallet, txn: Receipt, closed: CircleCheck };

function Node({ node, lit, done }) {
  const Icon = ICONS[node.icon];
  return (
    <div className="flex flex-col items-center w-20 sm:w-24 text-center">
      {/* opaque fills so the track line never shows through a node */}
      <div className={`w-14 h-14 rounded-2xl grid place-items-center border transition-all duration-500 ${done ? 'border-mint/60 bg-[#0f1d19] shadow-[0_0_24px_rgba(20,241,149,.2)]'
        : lit ? 'border-brand/70 bg-[#1a1229] shadow-[0_0_24px_rgba(153,69,255,.3)]' : 'border-line bg-[#090a0d]'}`}>
        {node.bank ? <BankBadge bank={node.bank} /> : <Icon className={`w-6 h-6 ${done ? 'text-mint' : lit ? 'text-[#c9a3ff]' : 'text-[#7d818c]'}`} />}
      </div>
      <div className="mt-2 text-xs font-semibold text-white truncate max-w-full">{node.bank ? node.bank.short : node.label}</div>
      <div className="text-[10px] text-muted truncate max-w-full">{node.sub}</div>
    </div>
  );
}

function LineAnim({ anim, phase, ms }) {
  const round = anim.kind === 'round';
  const running = phase === 'running';
  const done = phase === 'done';
  const dur = round ? ms / 2.2 : ms * 0.85;
  return (
    <div className="relative px-1">
      {/* track between first and last node centres */}
      <div className="absolute left-10 right-10 sm:left-12 sm:right-12 top-7 h-0.5 bg-white/10">
        {done && <div className={`h-full ${round ? 'bg-mint' : 'bg-gradient-to-r from-brand to-mint'}`} />}
        {running && !round && <div className="h-full bg-gradient-to-r from-brand to-mint" style={{ animation: `fill ${dur}ms linear forwards` }} />}
        {round && (running || done) && <div className="absolute inset-x-0 top-1.5 h-0.5 bg-mint/50" />}
        {running && (
          <span key={anim.running} className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-white shadow-[0_0_14px_4px_rgba(153,69,255,.8)]"
            style={{ animation: round ? `travel ${dur}ms ease-in-out 0s 2 alternate forwards` : `travel ${dur}ms linear forwards` }} />
        )}
      </div>
      {round && (running || done) && (
        <>
          <div className="absolute left-10 right-10 sm:left-12 sm:right-12 top-1 flex justify-around text-[10px] font-mono"><span className="text-sky-300">query →</span><span className="text-sky-300">query →</span></div>
          <div className="absolute left-10 right-10 sm:left-12 sm:right-12 top-10 flex justify-around text-[10px] font-mono"><span className="text-mint">← response</span><span className="text-mint">← response</span></div>
        </>
      )}
      <div className="relative flex justify-between">
        {anim.nodes.map((n, i) => (
          <Node key={i} node={n} lit={running && (i === 0 || round)} done={done && (i === anim.nodes.length - 1 || i === 0)} />
        ))}
      </div>
    </div>
  );
}

function Lane({ label, sub, from, to, color, reverse, phase, outcome, delay }) {
  const running = phase === 'running';
  const done = phase === 'done';
  const moved = outcome === 'settled';
  const held = outcome === 'aborted'; // reserved, then released
  return (
    <div>
      <div className="flex justify-between text-[10px] font-mono mb-1.5">
        <span style={{ color }}>{reverse ? `← ${label}` : `${label} →`}</span>
        <span className="text-muted">{from.short} → {to.short} · {sub}</span>
      </div>
      <div className={`relative h-0.5 ${done && !moved ? (held ? 'bg-amber-400/30' : 'bg-red-400/30') : 'bg-white/10'}`}>
        {done && moved && <div className="h-full" style={{ background: color }} />}
        {(running || done) && held && (
          <span className={`absolute top-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded-full text-[9px] font-bold whitespace-nowrap ${done ? 'bg-amber-300/15 text-amber-300 border border-amber-300/40' : 'bg-amber-300 text-black'}`}
            style={{ [reverse ? 'right' : 'left']: '6%' }}>{done ? 'released' : 'locked'}</span>
        )}
        {running && moved && (
          <span className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded-full text-[9px] font-bold text-black whitespace-nowrap"
            style={{ background: color, boxShadow: `0 0 14px ${color}`, left: reverse ? '100%' : '0%', animation: `${reverse ? 'travel-back' : 'travel'} 1200ms ease-in-out ${delay}ms forwards` }}>
            {label.split(' ')[0]}
          </span>
        )}
      </div>
    </div>
  );
}

function DvpAnim({ trade, phase }) {
  const left = trade.type === 'SWAP' ? trade.maker : trade.seller;
  const right = trade.type === 'SWAP' ? trade.cpty : trade.buyer;
  const assetLegs = trade.legs.filter((l) => l.kind === 'asset');
  const cash = trade.legs.find((l) => l.kind === 'cash');
  const signDelay = (i) => 150 + i * 220;
  return (
    <div>
      <div className="text-center text-[10px] font-mono tracking-[0.25em] text-muted mb-4">ATOMIC DVP · CSE → DRUNIX + wCBDC · STT3</div>
      <div className="flex items-center gap-3 sm:gap-5">
        <div className="flex flex-col items-center w-16 shrink-0"><BankBadge bank={left} size="lg" /><span className="mt-1.5 text-[11px] text-white font-semibold">{left.short}</span><span className="text-[10px] text-muted">{trade.type === 'SWAP' ? 'Maker' : 'Seller'}</span></div>
        <div className="flex-1 space-y-5">
          {assetLegs.map((l, i) => (
            <Lane key={l.asset} label={`Drunix · SettleLeg · ${l.label}`} sub={`${l.units.toLocaleString('en-US')} units`} from={l.from} to={l.to}
              color={i ? '#f59e0b' : '#60a5fa'} reverse={l.from.id !== left.id} phase={phase} outcome={trade.outcome} delay={1250} />
          ))}
          {cash && (
            <Lane label="wCBDC Platform · Debit · SI13" sub={`₹${cash.amount.toLocaleString('en-US')}`} from={cash.from} to={cash.to}
              color="#14f195" reverse={cash.from.id !== left.id} phase={phase} outcome={trade.outcome} delay={1250} />
          )}
        </div>
        <div className="flex flex-col items-center w-16 shrink-0"><BankBadge bank={right} size="lg" /><span className="mt-1.5 text-[11px] text-white font-semibold">{right.short}</span><span className="text-[10px] text-muted">{trade.type === 'SWAP' ? 'Counterparty' : 'Buyer'}</span></div>
      </div>

      <div className="mt-6 mx-auto max-w-md rounded-xl border border-line bg-black/40 p-3">
        <div className="flex items-center justify-center gap-2 text-xs text-white font-semibold"><Workflow className="w-4 h-4 text-mint" /> FastrPay CSE / DCE · BFT batch consensus</div>
        <div className="mt-2.5 grid grid-cols-4 gap-2">
          {BANKS.map((b, i) => {
            const silent = trade.faultyNodes.includes(b.id);
            const show = phase === 'done' || phase === 'running';
            return (
              <div key={b.id} className={`rounded-lg border px-1 py-1.5 text-center text-[10px] font-mono ${!show ? 'border-line text-muted'
                : silent ? 'border-red-400/30 text-red-300 bg-red-400/5' : 'border-mint/30 text-mint bg-mint/5'}`}
                style={show && phase === 'running' ? { animation: `pop .35s ease-out ${signDelay(i)}ms both` } : undefined}>
                <div className="flex items-center justify-center gap-1">{show && (silent ? <ShieldOff className="w-3 h-3" /> : <ShieldCheck className="w-3 h-3" />)}DCE-{b.short}</div>
                <div className="text-[9px] opacity-70">{!show ? 'idle' : silent ? 'silent' : 'signed'}</div>
              </div>
            );
          })}
        </div>
        <div className="mt-2 text-center text-[10px] font-mono text-muted">{trade.signers.length}/4 DCE signatures · quorum 2f+1 = {trade.quorum}</div>
      </div>
    </div>
  );
}

export default function LiveAnimation({ info, trade, phase, block, ms, live }) {
  const dvp = info.anim.kind === 'dvp';
  const bad = dvp && phase === 'done' && !trade.ok;
  const msg = phase === 'idle' ? 'Press "Run step" to animate this operation'
    : dvp
      ? phase === 'running'
        ? { settled: 'DCE nodes signing · Earmark + LockAsset · then Debit + SettleLeg together…', rejected: 'Collecting DCE signatures…', aborted: 'Earmark ACK · Commit event: LOCKED · waiting for commit decision…' }[trade.outcome]
        : { settled: `DvP settled atomically · Block #${block} ✓`, rejected: 'No BFT quorum · batch REJECTED · nothing reserved', aborted: 'Lock expired · ReleaseLock + ReleaseEarmark · batch ABORTED · nothing moved' }[trade.outcome]
      : phase === 'running' ? info.anim.running : `${info.anim.done.replace(' ✓', '')} · Block #${block} ✓`;
  return (
    <div className="rounded-2xl border border-line bg-panel p-5">
      <div className="flex items-center justify-between text-[10px] font-mono tracking-[0.2em] text-muted">
        <span>LIVE ANIMATION{live ? <span className="ml-2 text-mint">· UMI SANDBOX</span> : null}</span>
        <span>BLOCK <span className="text-sky-300">#{block}</span></span>
      </div>
      <div className="py-8 min-h-[190px] flex flex-col justify-center">
        {dvp ? <DvpAnim trade={trade} phase={phase} /> : <LineAnim anim={info.anim} phase={phase} ms={ms} />}
      </div>
      <div className="flex justify-center">
        <Pill tone={phase === 'idle' ? 'gray' : phase === 'running' ? 'amber' : bad ? (trade.outcome === 'aborted' ? 'amber' : 'red') : 'green'}>{msg}</Pill>
      </div>
    </div>
  );
}
