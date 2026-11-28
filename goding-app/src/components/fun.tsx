import { createRoot } from 'react-dom/client';
import type { ReactNode } from 'react';

/** Each 분반 has its own colour so it can be spotted in rankings and name tags. */
const CLASS_COLORS = ['#ff6a4d', '#ff4f8b', '#8b5cf6', '#3b82f6', '#14b8a6', '#f59e0b', '#22c55e', '#ec4899', '#6366f1'];
export function classColor(id: string | null | undefined): string {
  if (!id) return '#8b5cf6';
  return CLASS_COLORS[[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % CLASS_COLORS.length];
}

export const TILE_GRADIENTS = [
  'linear-gradient(145deg,#ff8a5c,#ff4f8b)',
  'linear-gradient(145deg,#a78bfa,#6d28d9)',
  'linear-gradient(145deg,#60a5fa,#2563eb)',
  'linear-gradient(145deg,#34d399,#0d9488)',
];

export function Ring({ value, max, size = 132, stroke = 12, color = '#fff', track = 'rgb(255 255 255 / .25)', children }: {
  value: number; max: number; size?: number; stroke?: number; color?: string; track?: string; children?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(1, max ? value / max : 0));
  return (
    <div className="ring-wrap" style={{ width: size, height: size }}>
      <svg width={size} height={size} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle className="ring-arc" cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - pct)} />
      </svg>
      <div className="ring-center">{children}</div>
    </div>
  );
}

export function Flame({ size = 22 }: { size?: number }) {
  return (
    <svg className="flame" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <defs><linearGradient id="fl" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#ff4f1f" /><stop offset=".6" stopColor="#ff9f1c" /><stop offset="1" stopColor="#ffd84d" /></linearGradient></defs>
      <path d="M12 2c1 3.5 5 5.5 5 11a5 5 0 0 1-10 0c0-2.6 1.4-4.1 2.4-5.2.3 1.6 1.1 2.6 2 3.2C11 8.4 11.5 5 12 2z" fill="url(#fl)" />
    </svg>
  );
}

export function ClassChip({ id, name }: { id: string | null | undefined; name: string }) {
  if (!name) return null;
  return <span className="class-chip" style={{ background: classColor(id) }}>{name}</span>;
}

/** Short celebratory burst. Respects reduced motion. */
export function confetti() {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const host = document.createElement('div');
  host.className = 'confetti';
  document.body.appendChild(host);
  const colors = ['#ff6a4d', '#ff4f8b', '#8b5cf6', '#3b82f6', '#ffc83d', '#a3e635'];
  const root = createRoot(host);
  root.render(
    <>
      {Array.from({ length: 70 }, (_, i) => (
        <i key={i} style={{
          left: `${Math.random() * 100}%`, background: colors[i % colors.length],
          animationDelay: `${Math.random() * 0.3}s`,
          ['--dx' as string]: `${(Math.random() - 0.5) * 160}px`, ['--rot' as string]: `${Math.random() * 720}deg`,
        }} />
      ))}
    </>,
  );
  setTimeout(() => { root.unmount(); host.remove(); }, 2400);
}
