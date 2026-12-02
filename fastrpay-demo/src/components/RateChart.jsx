import React, { useMemo, useState } from 'react';
import { samplePaths, oneStep } from '../lib/quant.js';

const W = 640;
const H = 240;
const PAD = { l: 44, r: 16, t: 12, b: 28 };

/** Fan chart: simulated Vasicek short-rate paths, expected mean and ±2σ band. */
export default function RateChart({ r0, a, b, sigma, T = 2 }) {
  const [hover, setHover] = useState(null);
  const { t, paths, mean, lo, hi, yMin, yMax } = useMemo(() => {
    const sim = samplePaths({ r0, a, b, sigma, T });
    const m = sim.t.map((x) => oneStep(r0, a, b, sigma, x));
    const meanArr = m.map((s) => s.mean * 100);
    const loArr = m.map((s) => (s.mean - 2 * s.sd) * 100);
    const hiArr = m.map((s) => (s.mean + 2 * s.sd) * 100);
    const all = [...sim.paths.flat(), ...loArr, ...hiArr, b * 100];
    const pad = 0.15;
    return { ...sim, mean: meanArr, lo: loArr, hi: hiArr, yMin: Math.floor((Math.min(...all) - pad) * 2) / 2, yMax: Math.ceil((Math.max(...all) + pad) * 2) / 2 };
  }, [r0, a, b, sigma, T]);

  const x = (v) => PAD.l + (v / T) * (W - PAD.l - PAD.r);
  const y = (v) => PAD.t + (1 - (v - yMin) / (yMax - yMin)) * (H - PAD.t - PAD.b);
  const line = (arr) => arr.map((v, i) => `${i ? 'L' : 'M'}${x(t[i]).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const band = `${line(hi)}${lo.map((v, i) => [i, v]).reverse().map(([i, v]) => `L${x(t[i]).toFixed(1)},${y(v).toFixed(1)}`).join('')}Z`;
  const yTicks = [];
  for (let v = yMin; v <= yMax + 1e-9; v += (yMax - yMin) > 4 ? 1 : 0.5) yTicks.push(+v.toFixed(2));

  const onMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const tv = Math.min(T, Math.max(0, ((px - PAD.l) / (W - PAD.l - PAD.r)) * T));
    setHover(Math.round((tv / T) * (t.length - 1)));
  };

  return (
    <div>
      <div className="flex flex-wrap gap-4 text-[11px] text-[#b5b8c0] mb-2">
        <span className="flex items-center gap-1.5"><span className="w-4 h-0.5 bg-[#9945ff]/60" />Simulated paths ({paths.length})</span>
        <span className="flex items-center gap-1.5"><span className="w-4 h-0.5 bg-white" />Expected rate E[r(t)]</span>
        <span className="flex items-center gap-1.5"><span className="w-4 h-2.5 rounded-sm bg-[#9945ff]/20" />±2σ band</span>
        <span className="flex items-center gap-1.5"><span className="w-4 border-t border-dashed border-mint" />Long-run b</span>
      </div>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto select-none" onMouseMove={onMove} onMouseLeave={() => setHover(null)} role="img"
          aria-label={`Vasicek short-rate fan chart from ${(r0 * 100).toFixed(2)}% reverting to ${(b * 100).toFixed(2)}% over ${T} years`}>
          {yTicks.map((v) => (
            <g key={v}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke="rgba(255,255,255,.06)" />
              <text x={PAD.l - 8} y={y(v) + 3.5} textAnchor="end" fontSize="10" fill="#8a8f9a" fontFamily="JetBrains Mono, monospace">{v.toFixed(1)}%</text>
            </g>
          ))}
          {[0, 0.5, 1, 1.5, 2].filter((v) => v <= T).map((v) => (
            <text key={v} x={x(v)} y={H - 8} textAnchor="middle" fontSize="10" fill="#8a8f9a" fontFamily="JetBrains Mono, monospace">{v}y</text>
          ))}
          <path d={band} fill="rgba(153,69,255,.14)" />
          {paths.map((p, i) => <path key={i} d={line(p)} fill="none" stroke="rgba(153,69,255,.38)" strokeWidth="1" />)}
          <line x1={PAD.l} x2={W - PAD.r} y1={y(b * 100)} y2={y(b * 100)} stroke="#14f195" strokeDasharray="4 4" strokeWidth="1.5" />
          <path d={line(mean)} fill="none" stroke="#fff" strokeWidth="2" />
          <circle cx={x(0)} cy={y(r0 * 100)} r="4" fill="#fff" stroke="#0e1014" strokeWidth="2" />
          {hover !== null && (
            <g>
              <line x1={x(t[hover])} x2={x(t[hover])} y1={PAD.t} y2={H - PAD.b} stroke="rgba(255,255,255,.35)" />
              <circle cx={x(t[hover])} cy={y(mean[hover])} r="4" fill="#fff" stroke="#0e1014" strokeWidth="2" />
            </g>
          )}
        </svg>
        {hover !== null && (
          <div className="pointer-events-none absolute top-2 rounded-lg border border-line bg-black/90 px-3 py-2 text-[11px] font-mono shadow-xl"
            style={{ left: `${Math.min(70, (x(t[hover]) / W) * 100 + 2)}%` }}>
            <div className="text-muted">t = {t[hover].toFixed(2)}y</div>
            <div className="text-white">E[r] {mean[hover].toFixed(3)}%</div>
            <div className="text-[#b5b8c0]">±2σ {lo[hover].toFixed(2)}% – {hi[hover].toFixed(2)}%</div>
          </div>
        )}
      </div>
    </div>
  );
}
