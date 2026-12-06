import { useNavigate } from 'react-router-dom';

const TABS = [
  { to: '/bible', label: '맥체인' },
  { to: '/bible/books', label: '성경 전체' },
  { to: '/bible/dic', label: '성경사전' },
] as const;

/** 성경 탭 맨 위: 맥체인 읽기표 · 성경 전체 · 성경사전 (토브성경 메뉴처럼). 탭끼리는 뒤로 가기에 쌓이지 않아요. */
export function BibleTabs({ on }: { on: (typeof TABS)[number]['to'] }) {
  const nav = useNavigate();
  return (
    <>
      <div className="topbar"><span className="title">성경</span></div>
      <div className="seg" role="group" aria-label="성경 메뉴">
        {TABS.map((t) => <button key={t.to} aria-pressed={on === t.to} onClick={() => on !== t.to && nav(t.to, { replace: true })}>{t.label}</button>)}
      </div>
    </>
  );
}
