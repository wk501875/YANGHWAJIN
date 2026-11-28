import { useEffect, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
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

/** Name label used everywhere: students "이름 · 분반", teachers "이름 선생님 · 분반", 주임·차장 "이름 직분". */
export function nameLabel(p: Person): { main: string; sub: string } {
  if (p.title) return { main: `${p.name} ${p.title}`, sub: '' };
  if (p.role === 'teacher') return { main: `${p.name} 선생님`, sub: className(p.classId) };
  return { main: p.name + (p.role === 'officer' ? ' (임원)' : ''), sub: className(p.classId) };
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
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={label}>
        <div className="grip" />
        {children}
      </div>
    </div>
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
