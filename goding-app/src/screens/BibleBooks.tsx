import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import * as tov from '../api/tov';
import { BOOK_CHAPTERS, BOOK_NAMES } from '../lib/mccheyne';
import { Icon } from '../components/Icon';
import { PageHead } from '../components/ui';
import { BibleTabs } from '../components/BibleTabs';

const LAST = 'bible-last';
/** 성경 전체에서 마지막으로 연 장 (이 기기에만). */
export function readLast(): { book: number; ch: number } | null {
  try { const v = JSON.parse(localStorage.getItem(LAST) ?? 'null'); return v && v.book >= 1 && v.book <= 66 ? v : null; } catch { return null; }
}
export function saveLast(book: number, ch: number) {
  try { localStorage.setItem(LAST, JSON.stringify({ book, ch })); } catch { /* 저장 안 됨 */ }
}

const unit = (book: number) => (book === 19 ? '편' : '장');
const FROM = { from: 'books' };

/** 성경 전체: 66권 → 장 → 읽기. 맥체인 기록·점수와는 따로예요. */
export function BibleBooks() {
  const [params, setParams] = useSearchParams();
  const book = Math.min(66, Math.max(0, Number(params.get('b')) || 0));
  const last = readLast();
  const [info, setInfo] = useState<tov.BookInfo | null>(null);
  const [openGuide, setOpenGuide] = useState<string | null>(null);
  useEffect(() => { setInfo(null); setOpenGuide(null); if (book) tov.bookInfo(book).then(setInfo).catch(() => undefined); }, [book]);

  if (book) {
    const n = BOOK_CHAPTERS[book - 1];
    return (
      <main className="page">
        <PageHead back title={BOOK_NAMES[book - 1]} eyebrow={`${book <= 39 ? '구약' : '신약'} · ${n}${unit(book)}`} />
        <section className="card">
          <div className="ch-grid">
            {Array.from({ length: n }, (_, k) => k + 1).map((ch) => (
              <Link key={ch} to={`/bible/${book}/${ch}`} state={FROM} className={`ch-cell nodeco ${last?.book === book && last.ch === ch ? 'on' : ''}`}>{ch}</Link>
            ))}
          </div>
        </section>
        {info?.guide && info.guide.length > 0 && (
          <section className="card stack g4">
            <div className="card-head"><h3>{info.name} 개요</h3><span className="tiny muted">{info.section}</span></div>
            {info.guide.map((g) => (
              <div key={g.title} className="divided-top">
                <button className="list-row row-btn" aria-expanded={openGuide === g.title} onClick={() => setOpenGuide(openGuide === g.title ? null : g.title)}>
                  <span className="f1 semi">{g.title}</span><span className={openGuide === g.title ? 'chev open' : 'chev'}><Icon name="next" size={16} /></span>
                </button>
                {openGuide === g.title && <p className="dic-text pb8">{g.text}</p>}
              </div>
            ))}
            {info.lectures?.filter((x) => tov.sermonUrl(x)).map((x, k) => (
              <a key={k} href={tov.sermonUrl(x)} target="_blank" rel="noopener noreferrer" className="list-row nodeco inherit divided-top">
                <Icon name="play" size={16} />
                <span className="f1 min0"><span className="semi">{x.ref} 강의</span><span className="tiny muted block">{[x.speaker, x.date?.slice(0, 4)].filter(Boolean).join(' · ')}</span></span>
              </a>
            ))}
          </section>
        )}
      </main>
    );
  }

  const section = (title: string, from: number, to: number) => (
    <>
      <div className="section-title">{title}</div>
      <section className="card">
        <div className="book-grid">
          {BOOK_NAMES.slice(from - 1, to).map((name, k) => (
            <button key={name} className="book-cell" onClick={() => setParams({ b: String(from + k) })}>{name}</button>
          ))}
        </div>
      </section>
    </>
  );

  return (
    <main className="page">
      <BibleTabs on="/bible/books" />
      {last && (
        <Link to={`/bible/${last.book}/${last.ch}`} state={FROM} className="card row nodeco inherit">
          <span className="icon-tile"><Icon name="book" size={20} /></span>
          <span className="f1"><span className="tiny muted block">이어 읽기</span><span className="bold fs17">{BOOK_NAMES[last.book - 1]} {last.ch}{unit(last.book)}</span></span>
          <Icon name="next" size={18} />
        </Link>
      )}
      {section('구약', 1, 39)}
      {section('신약', 40, 66)}
      <span className="tiny muted px4">여기서 읽는 건 맥체인 읽음 기록과 말씀 랭킹 점수에 들어가지 않아요.</span>
    </main>
  );
}
