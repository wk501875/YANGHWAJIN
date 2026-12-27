import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useBackClose } from '../lib/nav';
import type { Verse } from '../api/types';
import * as jbch from '../api/jbch';
import * as tov from '../api/tov';
import { DicInline } from '../components/Dic';
import { useApp, useDerived } from '../store/AppStore';
import { BOOK_CHAPTERS, chapterRef, dateKey, fromKey, readingFor } from '../lib/mccheyne';
import { copyText, shareVerse } from '../lib/share';
import { Icon } from '../components/Icon';
import { saveLast } from './BibleBooks';
import { Sheet } from '../components/ui';

const HL = { yellow: 'var(--hl-yellow)', mint: 'var(--hl-mint)', blue: 'var(--hl-blue)' } as const;
const HL_NAME = { yellow: '노랑', mint: '초록', blue: '파랑' } as const;

/** "시편 145:18-20, 22" · across chapters: "출애굽기 11:3, 12:1-2". Verses must be in reading order. */
export function refOf(book: string, vs: Verse[]): string {
  const byChapter: Array<{ chapter: number; nums: number[] }> = [];
  for (const v of vs) {
    const last = byChapter[byChapter.length - 1];
    if (last && last.chapter === v.chapter) last.nums.push(v.paragraph); else byChapter.push({ chapter: v.chapter, nums: [v.paragraph] });
  }
  const parts = byChapter.map(({ chapter, nums }) => {
    const ranges: string[] = [];
    for (let i = 0; i < nums.length;) {
      let j = i;
      while (j + 1 < nums.length && nums[j + 1] === nums[j] + 1) j++;
      ranges.push(j > i ? `${nums[i]}-${nums[j]}` : `${nums[i]}`);
      i = j + 1;
    }
    return `${chapter}:${ranges.join(', ')}`;
  });
  return `${book} ${parts.join(', ')}`.trim();
}

export function Reader() {
  const { idx = '0', book: bookP, ch: chP } = useParams();
  const i = Math.min(3, Math.max(0, Number(idx) || 0));
  // /bible/:book/:ch — 맥체인 밖의 아무 장 (성경 검색 결과에서 열 때). ?v=절 코드로 그 절을 보여 줘요.
  const free = bookP !== undefined;
  const fb = Math.min(66, Math.max(1, Number(bookP) || 1));
  const fmax = BOOK_CHAPTERS[fb - 1];
  const fch = Math.min(fmax, Math.max(1, Number(chP) || 1));
  const nav = useNavigate();
  const loc = useLocation();
  const [params] = useSearchParams();
  const todayKey = dateKey(new Date());
  const day = /^\d{4}-\d{2}-\d{2}$/.test(params.get('d') ?? '') ? params.get('d')! : todayKey;
  const isToday = day === todayKey;
  const q = isToday ? '' : `?d=${day}`;
  const { s, markRead, unmarkRead, highlight, share, toast, setReaderSize, takeBreakBible } = useApp();
  const breakRead = (loc.state as { breakRead?: boolean } | null)?.breakRead === true; // 공부 쉬는 시간에 연 장
  const { streak } = useDerived();
  const future = day > todayKey; // 아직 안 온 날은 읽음 표시를 못 해요
  const chapters = readingFor(fromKey(day));
  const c = free ? chapterRef(fb, fch) : chapters[i];
  const target = free ? params.get('v') : null;
  const [verses, setVerses] = useState<Verse[] | null>(null);
  const [err, setErr] = useState('');
  const [videos, setVideos] = useState<jbch.ChapterVideo[]>([]);
  const [picked, setPicked] = useState<string[]>([]); // verse codes; tap to add or remove
  const [notes, setNotes] = useState<Record<number, tov.ChapterNotes>>({}); // 장 번호 → 토브성경 자료
  const [word, setWord] = useState<string | null>(null); // 펼친 단어: `${절 코드}|${단어}`
  const [lookup, setLookup] = useState<((w: string) => tov.DicHit | null) | null>(null); // 사전에 있는 단어만 보여 줘요
  const [moreSermons, setMoreSermons] = useState(false);
  const [reload, setReload] = useState(0);
  const [allDone, setAllDone] = useState(false);
  const chaptersMulti = jbch.chaptersOf(c).length > 1;
  const doneList = s.readDone[day] ?? [];
  const done = doneList.includes(i);

  useEffect(() => {
    window.scrollTo(0, 0);
    setPicked([]);
    setVerses(null);
    setErr('');
    jbch.getReading(c).then(setVerses).catch((e) => setErr(e.message || '본문을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.'));
    setVideos([]);
    jbch.chapterVideos(c).then(setVideos).catch(() => undefined); // 영상은 덤: 못 불러와도 조용히 넘어가요
    setNotes({}); setMoreSermons(false);
    if (c.book) {
      Promise.all(jbch.chaptersOf(c).map((ch) => tov.chapterNotes(c.book, ch).catch(() => null)))
        .then((l) => { if (l.some((x) => x?.tags)) tov.dicLookup().then((f) => setLookup(() => f)).catch(() => undefined); return l; })
        .then((l) => setNotes(Object.fromEntries(l.filter((x): x is tov.ChapterNotes => !!x).map((x) => [x.c, x]))));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.ref, reload]);

  // 성경 전체에서 연 장은 "이어 읽기"로 기억해요
  const fromBooks = (loc.state as { from?: string } | null)?.from === 'books';
  useEffect(() => { if (free && fromBooks) saveLast(fb, fch); }, [free, fromBooks, fb, fch]);

  // 검색에서 고른 절로 스크롤. 아니면 이 장을 읽다 멈춘 곳으로 돌아가요.
  const posKey = free ? `pos:${fb}:${fch}` : `pos:${day}:${i}`;
  useEffect(() => {
    if (!verses) return;
    if (target) { document.getElementById(`v-${target}`)?.scrollIntoView({ block: 'center' }); return; }
    let saved: string | null = null;
    try { saved = localStorage.getItem(posKey); } catch { /* 저장 안 됨 */ }
    const el = saved && verses.some((v) => v.code === saved) && verses[0].code !== saved ? document.getElementById(`v-${saved}`) : null;
    if (el) { el.scrollIntoView({ block: 'start' }); window.scrollBy(0, -72); toast('읽던 곳으로 왔어요'); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [verses, target]);
  // 스크롤할 때 화면 맨 위에 보이는 절을 기억해요 (다른 장 30개까지만)
  useEffect(() => {
    if (!verses?.length) return;
    let t = 0;
    const onScroll = () => {
      window.clearTimeout(t);
      t = window.setTimeout(() => {
        const top = verses.find((v) => (document.getElementById(`v-${v.code}`)?.getBoundingClientRect().bottom ?? 0) > 80);
        try {
          if (!top || top.code === verses[0].code) localStorage.removeItem(posKey);
          else {
            localStorage.setItem(posKey, top.code);
            const keys = Object.keys(localStorage).filter((k) => k.startsWith('pos:'));
            if (keys.length > 30) keys.slice(0, keys.length - 30).forEach((k) => localStorage.removeItem(k));
          }
        } catch { /* 저장 안 됨 */ }
      }, 400);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); window.clearTimeout(t); };
  }, [verses, posKey]);

  // 설교: 최근 것부터 (여러 장이면 장 순서대로 모아서)
  const sermons = useMemo(() => Object.values(notes).flatMap((n) => [...(n.sermons ?? [])].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))), [notes]);
  const sel = useMemo(() => (verses ?? []).filter((v) => picked.includes(v.code)), [verses, picked]);
  const ref = refOf(c.bookName ?? '', sel);
  const clear = () => setPicked([]);

  useBackClose(sel.length > 0, clear);
  // Esc로도 선택을 풀어요
  useEffect(() => {
    if (!sel.length) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') clear(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sel.length]);
  const guard = (fn: () => void) => fn;

  const toggle = (v: Verse) => setPicked((p) => (p.includes(v.code) ? p.filter((x) => x !== v.code) : [...p, v.code]));
  const sameColor = sel.length > 0 && sel.every((v) => s.highlights[v.code] === s.highlights[sel[0].code]) ? s.highlights[sel[0].code] : undefined;
  const anyHighlighted = sel.some((v) => s.highlights[v.code]);

  async function onShare() {
    const r = await shareVerse(sel.map((v) => ({ n: v.paragraph, text: v.sentence })), ref);
    if (r === 'cancelled') return;
    if (r === 'failed') { toast('공유가 막혀 있어요. 복사를 눌러 붙여 넣어 주세요'); return; }
    const first = share();
    toast(r === 'copied' ? '복사했어요. 카톡에 붙여 넣어 보내세요' : first ? '공유했어요 · 말씀 랭킹 +1점' : '공유했어요');
    clear();
  }

  async function onCopy() {
    const body = sel.length > 1 ? sel.map((v) => `${v.paragraph} ${v.sentence}`).join('\n') : sel[0].sentence;
    toast((await copyText(`${body}\n(${ref})`)) ? '복사했어요' : '복사가 막혀 있어요. 길게 눌러 복사해 주세요');
    clear();
  }

  /** Back to the reading list: pop if we came from it, otherwise replace so back doesn't revisit this chapter. */
  function leave() {
    if (free) { if (loc.key === 'default') nav(fromBooks ? '/bible/books' : '/bible/search', { replace: true }); else nav(-1); return; }
    if ((loc.state as { fromBible?: boolean } | null)?.fromBible) nav(-1);
    else nav(`/bible${q}`, { replace: true });
  }

  function finish() {
    if (future) return;
    markRead(i, day);
    try { localStorage.removeItem(posKey); } catch { /* 저장 안 됨 */ }
    if (breakRead) { takeBreakBible(); toast('쉬는 시간 끝 · 공부 탭에서 "이어 하기"를 눌러요'); nav('/study', { replace: true }); return; }
    // 다음 순서의 안 읽은 장으로 (4장 뒤엔 1장부터 다시 찾아요)
    const order = [1, 2, 3].map((d) => (i + d) % 4);
    const left = order.find((k) => !doneList.includes(k));
    if (left === undefined) { setAllDone(true); return; }
    toast(`${c.ref} 읽음 · 다음은 ${chapters[left].ref}`);
    nav(`/read/${left}${q}`, { replace: true, state: loc.state });
  }

  return (
    <main className="page reader">
      <div className="topbar items-center reader-top">
        <button className="circle-btn" onClick={guard(leave)} aria-label="읽기 목록으로"><Icon name="back" /></button>
        <div className="center">
          <div className="eyebrow">{free ? '성경' : `${isToday ? '오늘' : `${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일`} 맥체인 ${i + 1} / 4`}</div>
          <h1 className="title fs18 m0">{c.ref}</h1>
        </div>
        <div className="row g2" role="group" aria-label="글자 크기">
          <button className="circle-btn fs13 bold" onClick={() => setReaderSize(s.readerSize - 1.5)} aria-label="글자 작게" disabled={s.readerSize <= 15}>가-</button>
          <button className="circle-btn fs16 bold" onClick={() => setReaderSize(s.readerSize + 1.5)} aria-label="글자 크게" disabled={s.readerSize >= 24}>가+</button>
        </div>
      </div>

      {jbch.isMock && <div className="tag self-center">개발 모드 · 예시 본문(시편 145편)</div>}

      <article className="card verses" style={{ fontSize: s.readerSize }}>
        {err && <div className="stack g8 items-start"><p className="muted small m0">{err}</p><button className="btn soft sm" onClick={() => setReload((n) => n + 1)}>다시 불러오기</button></div>}
        {!verses && !err && <p className="muted small">본문을 불러오는 중…</p>}
        {verses?.length === 0 && <p className="muted small">본문이 없어요.</p>}
        {verses && verses.length > 0 && <p className="tiny muted verse-hint" style={sel.length ? { visibility: 'hidden' } : undefined}>절을 눌러 고르면 형광펜, 복사, 공유를 할 수 있어요. 여러 절도 고를 수 있어요.</p>}
        {verses?.map((v, k) => {
          const h = s.highlights[v.code];
          const newChapter = k > 0 && verses[k - 1].chapter !== v.chapter;
          const on = picked.includes(v.code);
          return (
            <div className="contents" key={v.code}>
              {newChapter && <div className="tiny muted bold verse-chapter">{v.chapter}{c.book === 19 ? '편' : '장'}</div>}
              {notes[v.chapter]?.headings?.filter((x) => x.v === v.paragraph).map((x) => (
                <h4 key={x.text} className="verse-heading">{x.text}
                  {x.refs?.map((r) => <Link key={r.code} className="heading-ref" to={`/bible/${Number(r.code.slice(0, 2))}/${Number(r.code.slice(2, 5))}?v=${r.code}`} state={loc.state}>{r.text}</Link>)}
                </h4>
              ))}
              <button
                type="button"
                onClick={() => toggle(v)}
                aria-pressed={on}
                id={`v-${v.code}`}
                className={v.code === target ? 'verse target' : 'verse'}
                style={!on && h ? { background: HL[h] } : undefined}
              >
                <span className="num verse-no">{v.paragraph}</span>
                <span>{v.sentence}</span>
              </button>
              {lookup && (() => {
                const hits = (notes[v.chapter]?.tags?.[v.paragraph] ?? []).filter((w) => lookup(w));
                if (!hits.length) return null;
                const open = word?.startsWith(`${v.code}|`) ? word.slice(v.code.length + 1) : null;
                return (
                  <>
                    <div className="verse-words">
                      {hits.map((w) => (
                        <button key={w} type="button" className="word-chip" aria-expanded={open === w} aria-label={`성경사전 ${w}`}
                          onClick={() => setWord(open === w ? null : `${v.code}|${w}`)}>{w}</button>
                      ))}
                    </div>
                    {open && <DicInline word={open} onClose={() => setWord(null)} />}
                  </>
                );
              })()}
            </div>
          );
        })}
      </article>

      {videos.length > 0 && (
        <section className="card stack g10">
          <div className="card-head"><h3>이 장 말씀 영상</h3><span className="tiny muted">선교회 궁금해요</span></div>
          {videos.map((v) => (
            <a key={v.id} href={v.url} target="_blank" rel="noopener noreferrer" className="video-row nodeco inherit">
              <span className="video-thumb">
                {v.thumb && <img src={v.thumb} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
                <span className="video-play"><Icon name="play" size={16} /></span>
              </span>
              <span className="f1 min0">
                <span className="semi clamp2">{v.title}</span>
                <span className="tiny muted block mt4">{v.speaker}{chaptersMulti ? ` · ${v.chapter}${c.book === 19 ? '편' : '장'}` : ''}</span>
              </span>
            </a>
          ))}
        </section>
      )}

      {sermons.length > 0 && (
        <section className="card stack g10">
          <div className="card-head"><h3>이 장 설교</h3><span className="tiny muted">{sermons.length}편 · 토브성경</span></div>
          {sermons.slice(0, moreSermons ? undefined : 4).map((x, k) => (
            <a key={`${x.id}-${k}`} href={tov.sermonUrl(x)} target="_blank" rel="noopener noreferrer" className="video-row nodeco inherit">
              <span className="video-thumb">
                {tov.sermonThumb(x) && <img src={tov.sermonThumb(x)} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
                <span className="video-play"><Icon name="play" size={16} /></span>
              </span>
              <span className="f1 min0">
                <span className="semi clamp2">{x.title ?? x.ref}</span>
                <span className="tiny muted block mt4">{[x.ref, x.speaker, x.date?.slice(0, 4)].filter(Boolean).join(' · ')}</span>
              </span>
            </a>
          ))}
          {sermons.length > 4 && <button className="btn soft sm" onClick={() => setMoreSermons(!moreSermons)}>{moreSermons ? '접기' : `${sermons.length - 4}편 더 보기`}</button>}
        </section>
      )}

      {sel.length > 0 && (
        <section className="card stack float-card" role="region" aria-label="고른 절" aria-live="polite">
          <div className="row between">
            <span className="small bold">{ref} <span className="muted medium">· {sel.length}절 선택</span></span>
            <button className="circle-btn bg-sunk" onClick={clear} aria-label="선택 해제"><Icon name="close" size={18} /></button>
          </div>
          <div className="row g10 wrap">
            {(Object.keys(HL) as Array<keyof typeof HL>).map((k) => (
              <button key={k} aria-label={`형광펜 ${HL_NAME[k]}`} aria-pressed={sameColor === k} onClick={() => { sel.forEach((v) => highlight(v.code, k)); clear(); toast(`${HL_NAME[k]} 형광펜으로 칠했어요`); }}
                className={`swatch ${sameColor === k ? 'on' : ''}`} style={{ background: HL[k] }}>{sameColor === k && <Icon name="check" size={18} stroke={3} />}</button>
            ))}
            {anyHighlighted && <button className="btn soft sm" onClick={() => { sel.forEach((v) => highlight(v.code, null)); clear(); }}>지우기</button>}
          </div>
          <div className="row g8">
            <button className="btn soft f1" onClick={onCopy}><Icon name="copy" /> 복사</button>
            <button className="btn kakao f1" onClick={onShare}><Icon name="share" /> 카톡 공유</button>
          </div>
        </section>
      )}

      {sel.length === 0 && <div className="actionbar">
        {free ? (
          <div className="in">
            <button className="btn grey" disabled={fch <= 1} onClick={guard(() => nav(`/bible/${fb}/${fch - 1}`, { replace: true, state: loc.state }))} aria-label="이전 장"><Icon name="back" /></button>
            <button className="btn grey f1" onClick={guard(leave)}>{fromBooks ? '장 목록으로' : '검색 결과로'}</button>
            <button className="btn grey" disabled={fch >= fmax} onClick={guard(() => nav(`/bible/${fb}/${fch + 1}`, { replace: true, state: loc.state }))} aria-label="다음 장"><Icon name="next" /></button>
          </div>
        ) : (
        <div className="in">
          <button className="btn grey" onClick={guard(leave)} aria-label="읽기 목록으로"><Icon name="back" /></button>
          {done
            ? <button className="btn grey f1" onClick={guard(() => { unmarkRead(i, day); toast('읽음 표시를 취소했어요'); })}><Icon name="check" /> 읽음 · 눌러서 취소</button>
            : future
              ? <button className="btn grey f1" disabled>그날이 되면 표시할 수 있어요</button>
              : <button className="btn f1" disabled={!verses} onClick={guard(finish)}><Icon name="check" /> 다 읽었어요</button>}
          <button className="btn grey" disabled={i >= 3} onClick={guard(() => nav(`/read/${i + 1}${q}`, { replace: true, state: loc.state }))} aria-label="다음 장"><Icon name="next" /></button>
        </div>
        )}
      </div>}

      <Sheet open={allDone} onClose={() => { setAllDone(false); leave(); }} label="오늘 읽기 완료">
        <div className="stack g12 center items-center">
          <Icon name="check" size={32} stroke={2.6} />
          <h2 className="h3 m0">{isToday ? '오늘 맥체인 4장을 다 읽었어요' : `${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일 4장을 다 읽었어요`}</h2>
          {isToday && <p className="small muted m0">{streak}일 연속으로 읽고 있어요. 내일 말씀도 기다릴게요.</p>}
          <button className="btn full" onClick={() => { setAllDone(false); leave(); }}>읽기 목록으로</button>
        </div>
      </Sheet>
    </main>
  );
}
