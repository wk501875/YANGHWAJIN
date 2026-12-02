import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useBackClose } from '../lib/nav';
import type { Verse } from '../api/types';
import * as jbch from '../api/jbch';
import { useApp } from '../store/AppStore';
import { dateKey, fromKey, readingFor } from '../lib/mccheyne';
import { copyText, shareVerse } from '../lib/share';
import { Icon } from '../components/Icon';

const HL = { yellow: 'var(--hl-yellow)', mint: 'var(--hl-mint)', blue: 'var(--hl-blue)' } as const;

export function Reader() {
  const { idx = '0' } = useParams();
  const i = Math.min(3, Math.max(0, Number(idx) || 0));
  const nav = useNavigate();
  const loc = useLocation();
  const [params] = useSearchParams();
  const todayKey = dateKey(new Date());
  const day = /^\d{4}-\d{2}-\d{2}$/.test(params.get('d') ?? '') ? params.get('d')! : todayKey;
  const isToday = day === todayKey;
  const q = isToday ? '' : `?d=${day}`;
  const { s, markRead, highlight, share, toast, setReaderSize } = useApp();
  const chapters = readingFor(fromKey(day));
  const c = chapters[i];
  const [verses, setVerses] = useState<Verse[] | null>(null);
  const [err, setErr] = useState('');
  const [sel, setSel] = useState<Verse | null>(null);
  const doneList = s.readDone[day] ?? [];
  const done = doneList.includes(i);

  useEffect(() => {
    window.scrollTo(0, 0);
    setSel(null);
    setVerses(null);
    setErr('');
    jbch.getReading(c).then(setVerses).catch((e) => setErr(e.message || '본문을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.ref]);

  useBackClose(!!sel, () => setSel(null));
  /** With the verse card open, the first tap on any bottom control just closes the card. */
  const guard = (fn: () => void) => () => (sel ? setSel(null) : fn());

  const ref = (v: Verse) => `${c.bookName ?? ''} ${v.chapter}:${v.paragraph}`.trim();

  async function onShare(v: Verse) {
    const r = await shareVerse(v.sentence, ref(v));
    if (r === 'failed') return;
    const first = share();
    toast(r === 'copied' ? '복사했어요. 카톡에 붙여 넣어 보내세요' : first ? '공유했어요 · 말씀왕 +1점' : '공유했어요');
    setSel(null);
  }

  /** Back to the reading list: pop if we came from it, otherwise replace so back doesn't revisit this chapter. */
  function leave() {
    if ((loc.state as { fromBible?: boolean } | null)?.fromBible) nav(-1);
    else nav(`/bible${q}`, { replace: true });
  }

  function finish() {
    markRead(i, day);
    const left = chapters.findIndex((_, k) => k !== i && !doneList.includes(k));
    toast(left === -1 ? (isToday ? '오늘 4장을 모두 읽었어요' : `${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일 읽기를 마쳤어요`) : '읽음으로 표시했어요');
    if (left !== -1) nav(`/read/${left}${q}`, { replace: true, state: loc.state }); else leave();
  }

  return (
    <main className="page" style={{ paddingBottom: 140 }}>
      <div className="topbar" style={{ alignItems: 'center' }}>
        <button className="circle-btn" onClick={guard(leave)} aria-label="읽기 목록으로"><Icon name="back" /></button>
        <div style={{ textAlign: 'center' }}>
          <div className="eyebrow">{isToday ? '오늘' : `${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일`} 맥체인 {i + 1} / 4</div>
          <div className="title" style={{ fontSize: 18 }}>{c.ref}</div>
        </div>
        <div className="row" style={{ gap: 2 }} role="group" aria-label="글자 크기">
          <button className="circle-btn" style={{ width: 36, fontSize: 13, fontWeight: 700 }} onClick={() => setReaderSize(s.readerSize - 1.5)} aria-label="글자 작게" disabled={s.readerSize <= 15}>가-</button>
          <button className="circle-btn" style={{ width: 36, fontSize: 16, fontWeight: 700 }} onClick={() => setReaderSize(s.readerSize + 1.5)} aria-label="글자 크게" disabled={s.readerSize >= 24}>가+</button>
        </div>
      </div>

      {jbch.isMock && <div className="tag" style={{ alignSelf: 'center' }}>개발 모드 · 예시 본문(시편 145편)</div>}

      <article className="card" style={{ fontSize: s.readerSize, lineHeight: 1.7, letterSpacing: '-0.02em', color: 'var(--ink)', display: 'flex', flexDirection: 'column', gap: 2, padding: '14px 16px' }}>
        {err && <p className="muted small">{err}</p>}
        {!verses && !err && <p className="muted small">본문을 불러오는 중…</p>}
        {verses?.length === 0 && <p className="muted small">본문이 없어요.</p>}
        {verses?.map((v, k) => {
          const h = s.highlights[v.code];
          const newChapter = k > 0 && verses[k - 1].chapter !== v.chapter;
          const picked = sel?.code === v.code;
          return (
            <div key={v.code} style={{ display: 'contents' }}>
            {newChapter && <div className="tiny muted bold" style={{ padding: '14px 0 4px 32px' }}>{v.chapter}{c.book === 19 ? '편' : '장'}</div>}
            <button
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
            </div>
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
          <button className="btn grey" onClick={guard(leave)} aria-label="목록"><Icon name="more" /></button>
          <button className="btn" style={{ flex: 1 }} onClick={guard(finish)} disabled={done}><Icon name="check" /> {done ? '읽음' : '다 읽었어요'}</button>
          <button className="btn grey" onClick={guard(() => nav(`/read/${(i + 1) % 4}${q}`, { replace: true, state: loc.state }))} aria-label="다음 장"><Icon name="next" /></button>
        </div>
      </div>
    </main>
  );
}
