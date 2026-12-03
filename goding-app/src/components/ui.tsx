import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBackClose } from '../lib/nav';
import type { ClassGroup, Person } from '../api/types';
import { CLASSES } from '../api/mock';
import { Icon } from './Icon';

let CLASS_LIST: ClassGroup[] = CLASSES;
/** The store calls this whenever the class list loads, so names render everywhere. */
export function setClassList(list: ClassGroup[]) { if (list.length) CLASS_LIST = list; }
export const classList = () => CLASS_LIST;
export const className = (id: string | null | undefined) => CLASS_LIST.find((c) => c.id === id)?.name ?? '';

export function Avatar({ name, src, size = 40 }: { name: string; src?: string; size?: number }) {
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.38 }} aria-hidden="true">
      {src ? <img src={src} alt="" /> : name.slice(-2, -1) || name.slice(0, 1)}
    </span>
  );
}

/** Name label used everywhere: students and officers "이름 · 분반"; every teacher (교사, 주임, 차장) just "이름 선생님". */
export function nameLabel(p: Person): { main: string; sub: string } {
  if (p.role === 'teacher' || p.role === 'admin') return { main: `${p.name} 선생님`, sub: '' };
  return { main: p.name, sub: className(p.classId) };
}

export function NameTag({ p, size = 40, meta }: { p: Person; size?: number; meta?: string }) {
  const l = nameLabel(p);
  return (
    <div className="row" style={{ minWidth: 0 }}>
      <Avatar name={p.name} size={size} />
      <div style={{ minWidth: 0 }}>
        <div className="name">{l.main}{l.sub && <span className="name-sub"> · {l.sub}</span>}</div>
        {meta && <div className="name-sub">{meta}</div>}
      </div>
    </div>
  );
}

export function PageHead({ title, eyebrow, back, right }: { title: string; eyebrow?: string; back?: boolean; right?: ReactNode }) {
  const nav = useNavigate();
  return (
    <div className="topbar" style={{ alignItems: 'center' }}>
      <div className="row" style={{ minWidth: 0 }}>
        {back && <button className="circle-btn" onClick={() => ((window.history.state?.idx ?? 0) > 0 ? nav(-1) : nav('/'))} aria-label="뒤로"><Icon name="back" /></button>}
        <div style={{ minWidth: 0 }}>
          {eyebrow && <div className="eyebrow">{eyebrow}</div>}
          <h1 className="title">{title}</h1>
        </div>
      </div>
      {right}
    </div>
  );
}

export function Sheet({ open, onClose, children, label }: { open: boolean; onClose: () => void; children: ReactNode; label: string }) {
  useBackClose(open, onClose);
  const box = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  // Focus moves into the sheet when it opens, Tab stays inside it, and focus returns where it was on close.
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { closeRef.current(); return; }
      if (e.key !== 'Tab' || !box.current) return;
      const items = [...box.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])')];
      if (!items.length) { e.preventDefault(); return; }
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === box.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', k);
    return () => { window.removeEventListener('keydown', k); if (before && document.contains(before)) before.focus(); };
  }, [open]);
  if (!open) return null;
  return (
    <div className="scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={label} ref={box} tabIndex={-1} style={{ outline: 'none' }}>
        <div className="grip" />
        {children}
      </div>
    </div>
  );
}

/** A button for actions that can't be undone: the first tap asks, a second tap within 4 seconds does it. */
export function ConfirmButton({ label, confirmLabel = '정말 할까요?', onConfirm, className = 'btn grey sm', style, ariaLabel }: {
  label: ReactNode; confirmLabel?: string; onConfirm: () => void; className?: string; style?: CSSProperties; ariaLabel?: string;
}) {
  const [armed, setArmed] = useState(false);
  const timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <button
      type="button"
      className={className}
      aria-label={armed ? confirmLabel : ariaLabel}
      style={armed ? { ...style, background: 'var(--danger-fill)', color: '#fff' } : style}
      onClick={() => {
        if (armed) { window.clearTimeout(timer.current); setArmed(false); onConfirm(); return; }
        setArmed(true);
        timer.current = window.setTimeout(() => setArmed(false), 4000);
      }}
    >
      {armed ? confirmLabel : label}
    </button>
  );
}

export function timeAgo(iso: string): string {
  const d = new Date(iso);
  const diff = (Date.now() - d.getTime()) / 60000;
  if (diff < 1) return '방금';
  if (diff < 60) return `${Math.floor(diff)}분 전`;
  if (diff < 60 * 24) return `${Math.floor(diff / 60)}시간 전`;
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}

export const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
