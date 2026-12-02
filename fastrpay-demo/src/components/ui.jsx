import React from 'react';

export const inr = (n, d = 0) => '₹' + Number(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
export const num = (n, d = 0) => Number(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

export function Logo({ className = 'w-8 h-8' }) {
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

export function Card({ title, right, children, className = '', bodyClass = 'p-5' }) {
  return (
    <section className={`rounded-2xl border border-line bg-panel ${className}`}>
      {(title || right) && (
        <header className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-line">
          <h3 className="text-[13px] font-semibold tracking-wide text-white uppercase">{title}</h3>
          {right}
        </header>
      )}
      <div className={bodyClass}>{children}</div>
    </section>
  );
}

export function BankBadge({ bank, size = 'md' }) {
  const s = size === 'sm' ? 'w-6 h-6 text-[9px]' : size === 'lg' ? 'w-12 h-12 text-xs' : 'w-8 h-8 text-[10px]';
  return (
    <span className={`${s} shrink-0 rounded-lg grid place-items-center font-bold font-mono border`}
      style={{ color: bank.color, borderColor: bank.color + '55', background: bank.color + '14' }}>
      {bank.short.slice(0, 4).toUpperCase()}
    </span>
  );
}

export function Seg({ options, value, onChange, disabled }) {
  return (
    <div className="grid gap-1 p-1 rounded-xl border border-line bg-black/40" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0,1fr))` }}>
      {options.map((o) => (
        <button key={o.value} type="button" disabled={disabled} onClick={() => onChange(o.value)}
          className={`px-2 py-2 rounded-lg text-sm font-medium transition-colors disabled:cursor-not-allowed ${value === o.value
            ? 'bg-white text-black' : 'text-[#b5b8c0] hover:bg-white/5'}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

const PILL = {
  green: 'text-mint border-mint/30 bg-mint/10',
  amber: 'text-amber-300 border-amber-400/30 bg-amber-400/10',
  blue: 'text-sky-300 border-sky-400/30 bg-sky-400/10',
  red: 'text-red-300 border-red-400/30 bg-red-400/10',
  gray: 'text-[#a3a7b0] border-white/10 bg-white/5',
  purple: 'text-[#c9a3ff] border-brand/40 bg-brand/10',
};
export function Pill({ tone = 'gray', children, className = '' }) {
  return <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold tracking-wide ${PILL[tone]} ${className}`}>{children}</span>;
}

export const statusTone = (s) => ({
  PUBLISHED: 'green', ACTIVE: 'green', SETTLED: 'green', CONFIRMED: 'green',
  MAKER_SUBMITTED: 'amber', CHECKER_APPROVED: 'amber', INITIATED: 'amber', IN_PROGRESS: 'amber', PENDING: 'amber',
  FAILED: 'red', REJECTED: 'red',
}[s] ?? 'blue');

export function Stat({ label, value, sub, accent }) {
  return (
    <div className="rounded-xl border border-line bg-black/30 px-4 py-3">
      <div className="text-[10px] uppercase tracking-widest text-muted font-mono">{label}</div>
      <div className={`mt-1 text-xl font-semibold tabular ${accent ? 'text-mint' : 'text-white'}`}>{value}</div>
      {sub && <div className="text-[11px] text-muted mt-0.5">{sub}</div>}
    </div>
  );
}

export function Field({ label, children, hint }) {
  return (
    <label className="block">
      <span className="text-[11px] uppercase tracking-widest text-muted font-mono">{label}</span>
      <div className="mt-1.5">{children}</div>
      {hint && <span className="block mt-1 text-[11px] text-muted">{hint}</span>}
    </label>
  );
}

export const inputCls = 'w-full rounded-lg border border-line bg-black/50 px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-brand';
