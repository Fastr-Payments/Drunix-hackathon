import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Play, FastForward, Copy } from 'lucide-react';
import { terminalLines } from '../lib/terminal.js';

const TONE = {
  prompt: 'text-white',
  rule: 'text-[#3a3e48]',
  step: 'text-[#c9a3ff] font-semibold',
  chain: 'text-sky-300',
  audit: 'text-[#8a8f9a]',
  hi: 'text-mint',
  warn: 'text-amber-300',
  done: 'text-mint font-semibold',
  out: 'text-[#d4d6dc]',
};

export default function TerminalReplay({ pricing, mc }) {
  const lines = useMemo(() => terminalLines(pricing, mc), [pricing, mc]);
  const [shown, setShown] = useState(0);
  const [playing, setPlaying] = useState(true);
  const box = useRef(null);

  useEffect(() => {
    if (!playing) return undefined;
    if (shown >= lines.length) {
      setPlaying(false);
      return undefined;
    }
    const t = setTimeout(() => setShown((s) => s + 1), lines[shown]?.kind === 'rule' ? 15 : 45);
    return () => clearTimeout(t);
  }, [playing, shown, lines]);

  useEffect(() => {
    if (box.current && playing) box.current.scrollTop = box.current.scrollHeight;
  }, [shown, playing]);

  const replay = () => { setShown(0); setPlaying(true); };
  const copy = () => navigator.clipboard?.writeText(lines.map((l) => l.text).join('\n'));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight">Engine run in the terminal</h1>
          <p className="mt-1 text-sm text-muted">The output of <code className="font-mono text-[#d4d6dc]">py examples/basic_example.py</code>, rebuilt live from the pricing tab. Change a parameter there and the run updates.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={copy} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-line text-sm text-[#d4d6dc] hover:bg-white/5"><Copy className="w-4 h-4" />Copy</button>
          <button onClick={() => { setShown(lines.length); setPlaying(false); }} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-line text-sm text-[#d4d6dc] hover:bg-white/5"><FastForward className="w-4 h-4" />Show all</button>
          <button onClick={replay} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-black" style={{ background: 'linear-gradient(90deg,#9945FF,#14F195)' }}><Play className="w-4 h-4" />Replay</button>
        </div>
      </div>

      <div className="rounded-2xl border border-line bg-[#05060a] overflow-hidden shadow-[0_20px_60px_rgba(0,0,0,.5)]">
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-line bg-white/[0.03]">
          <span className="w-3 h-3 rounded-full bg-[#ff5f57]" /><span className="w-3 h-3 rounded-full bg-[#febc2e]" /><span className="w-3 h-3 rounded-full bg-[#28c840]" />
          <span className="ml-3 text-xs font-mono text-muted">powershell · fastrpay</span>
          <span className="ml-auto text-[11px] font-mono text-muted">{Math.min(shown, lines.length)}/{lines.length} lines</span>
        </div>
        <div ref={box} className="h-[68vh] min-h-[420px] overflow-auto scroll-thin px-5 py-4 font-mono text-[12px] leading-[1.55]">
          {lines.slice(0, shown).map((l, i) => (
            <div key={i} className={`whitespace-pre ${TONE[l.kind]}`}>{l.text || '\u00a0'}</div>
          ))}
          {shown >= lines.length && <div className="whitespace-pre text-white">PS C:\fastrpay&gt; <span className="caret" /></div>}
        </div>
      </div>
    </div>
  );
}
