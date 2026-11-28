import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { Verse } from '../api/types';
import * as jbch from '../api/jbch';
import { useApp } from '../store/AppStore';
import { dateKey, readingFor } from '../lib/mccheyne';
import { copyText, shareVerse } from '../lib/share';
import { Icon } from '../components/Icon';

const HL = { yellow: 'var(--hl-yellow)', mint: 'var(--hl-mint)', blue: 'var(--hl-blue)' } as const;

export function Reader() {
  const { idx = '0' } = useParams();
  const i = Math.min(3, Math.max(0, Number(idx) || 0));
  const nav = useNavigate();
  const { s, markRead, highlight, share, toast } = useApp();
  const chapters = readingFor(new Date());
  const c = chapters[i];
  const [verses, setVerses] = useState<Verse[] | null>(null);
  const [err, setErr] = useState('');
  const [sel, setSel] = useState<Verse | null>(null);
  const done = (s.readDone[dateKey(new Date())] ?? []).includes(i);

  useEffect(() => {
    window.scrollTo(0, 0);
    setSel(null);
    setVerses(null);
    setErr('');
    jbch.getChapter(c.book, c.chapter).then(setVerses).catch((e) => setErr(e.message));
  }, [c.book, c.chapter]);

  const ref = (v: Verse) => `${c.ref.replace(/[장편]$/, '')}:${v.paragraph}`;

  async function onShare(v: Verse) {
    const r = await shareVerse(v.sentence, ref(v));
    if (r === 'failed') return;
    const first = share();
    toast(r === 'copied' ? '복사했어요. 카톡에 붙여 넣어 보내세요' : first ? '공유했어요 · 말씀왕 +1점' : '공유했어요');
    setSel(null);
  }

  function finish() {
    markRead(i);
    const left = chapters.findIndex((_, k) => k !== i && !(s.readDone[dateKey(new Date())] ?? []).includes(k));
    toast(left === -1 ? '오늘 4장을 모두 읽었어요' : '읽음으로 표시했어요');
    if (left !== -1) nav(`/read/${left}`, { replace: true }); else nav('/bible');
  }

  return (
    <main className="page" style={{ paddingBottom: 140 }}>
      <div className="topbar" style={{ alignItems: 'center' }}>
        <button className="circle-btn" onClick={() => nav('/bible')} aria-label="오늘의 읽기로"><Icon name="back" /></button>
        <div style={{ textAlign: 'center' }}>
          <div className="eyebrow">맥체인 {i + 1} / 4</div>
          <div className="title" style={{ fontSize: 18 }}>{c.ref}</div>
        </div>
        <span style={{ width: 44 }} />
      </div>

      {jbch.isMock && <div className="tag" style={{ alignSelf: 'center' }}>개발 모드 · 예시 본문(시편 145편)</div>}

      <article className="card" style={{ fontSize: 18, lineHeight: 1.7, letterSpacing: '-0.02em', color: 'var(--ink)', display: 'flex', flexDirection: 'column', gap: 2, padding: '14px 16px' }}>
        {err && <p className="muted small">{err}</p>}
        {!verses && !err && <p className="muted small">본문을 불러오는 중…</p>}
        {verses?.map((v) => {
          const h = s.highlights[v.code];
          const picked = sel?.code === v.code;
          return (
            <button
              key={v.code}
              type="button"
              onClick={() => setSel(v)}
              aria-pressed={picked}
              style={{
                display: 'grid', gridTemplateColumns: '28px 1fr', gap: 8, width: '100%', textAlign: 'left',
                border: 0, borderRadius: 10, padding: '8px 8px 8px 4px', margin: '0 -4px', cursor: 'pointer', font: 'inherit', color: 'inherit',
                background: picked ? 'var(--accent-soft)' : h ? HL[h] : 'transparent',
                boxShadow: picked ? 'inset 0 0 0 1.5px var(--accent)' : undefined,
              }}
            >
              <span style={{ fontSize: 13, color: picked ? 'var(--accent)' : 'var(--faint)', fontWeight: 600, textAlign: 'right', paddingTop: 4 }} className="num">{v.paragraph}</span>
              <span>{v.sentence}</span>
            </button>
          );
        })}
      </article>

      {sel && (
        <section className="card stack" style={{ position: 'fixed', left: 16, right: 16, bottom: 'calc(env(safe-area-inset-bottom, 0px) + 96px)', zIndex: 30, maxWidth: 448, margin: '0 auto' }}>
          <div className="row between">
            <span className="small bold">{ref(sel)}</span>
            <button className="circle-btn" style={{ width: 32, height: 32, boxShadow: 'none', background: 'var(--sunk)' }} onClick={() => setSel(null)} aria-label="닫기"><Icon name="close" size={16} /></button>
          </div>
          <div className="row" style={{ gap: 10 }}>
            {(Object.keys(HL) as Array<keyof typeof HL>).map((k) => (
              <button key={k} aria-label={`형광펜 ${k}`} onClick={() => { highlight(sel.code, k); setSel(null); toast('하이라이트에 저장했어요'); }}
                style={{ width: 34, height: 34, borderRadius: '50%', border: s.highlights[sel.code] === k ? '2px solid var(--ink)' : '2px solid var(--line)', background: HL[k] }} />
            ))}
            {s.highlights[sel.code] && <button className="btn soft sm" onClick={() => { highlight(sel.code, null); setSel(null); }}>지우기</button>}
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn soft" style={{ flex: 1 }} onClick={async () => { toast((await copyText(`${sel.sentence} (${ref(sel)})`)) ? '복사했어요' : '복사가 막혀 있어요. 길게 눌러 복사해 주세요'); setSel(null); }}>
              <Icon name="copy" /> 복사
            </button>
            <button className="btn" style={{ flex: 1, background: '#fee500', color: '#191600' }} onClick={() => onShare(sel)}>
              <Icon name="share" /> 카톡 공유
            </button>
          </div>
        </section>
      )}

      <div className="actionbar">
        <div className="in">
          <button className="btn grey" onClick={() => nav('/bible')} aria-label="목록"><Icon name="more" /></button>
          <button className="btn" style={{ flex: 1 }} onClick={finish} disabled={done}><Icon name="check" /> {done ? '읽음' : '다 읽었어요'}</button>
          <button className="btn grey" onClick={() => nav(`/read/${(i + 1) % 4}`)} aria-label="다음 장"><Icon name="next" /></button>
        </div>
      </div>
    </main>
  );
}
