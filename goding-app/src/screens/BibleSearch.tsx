import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import * as jbch from '../api/jbch';
import { PageHead } from '../components/ui';

const PAGE = 100;

/** 찾는 단어를 굵게 */
function Marked({ text, q }: { text: string; q: string }) {
  if (!q) return <>{text}</>;
  const parts = text.split(q);
  return <>{parts.map((p, i) => <span key={i}>{p}{i < parts.length - 1 && <mark className="hit">{q}</mark>}</span>)}</>;
}

/** 성경 검색: 단어가 나오는 구절을 모두 찾고, 누르면 그 장으로 가요. */
export function BibleSearch() {
  const [params, setParams] = useSearchParams();
  const q = (params.get('q') ?? '').trim();
  const [text, setText] = useState(q);
  const [hits, setHits] = useState<jbch.SearchHit[] | null>(null);
  const [err, setErr] = useState('');
  const [book, setBook] = useState(0); // 0 = 전체
  const [shown, setShown] = useState(PAGE);

  useEffect(() => {
    setHits(null); setErr(''); setBook(0); setShown(PAGE);
    if (!q) return;
    let live = true;
    jbch.searchBible(q).then((h) => live && setHits(h)).catch(() => live && setErr('검색하지 못했어요. 인터넷 연결을 확인해 주세요.'));
    return () => { live = false; };
  }, [q]);

  const books = hits ? [...new Map(hits.map((h) => [h.book, h.bookName])).entries()].map(([b, name]) => ({ b, name, n: hits.filter((h) => h.book === b).length })) : [];
  const list = (hits ?? []).filter((h) => !book || h.book === book);

  return (
    <main className="page">
      <PageHead back title="성경 검색" />
      <form className="row g8" role="search" onSubmit={(e) => { e.preventDefault(); if (text.trim()) setParams({ q: text.trim() }, { replace: true }); }}>
        <input className="input f1" type="search" enterKeyHint="search" autoFocus={!q} placeholder="단어나 구절 (예: 니고데모, 믿음 소망)" value={text} onChange={(e) => setText(e.target.value)} aria-label="찾을 단어" />
        <button className="btn" disabled={!text.trim()}>찾기</button>
      </form>

      {q && !hits && !err && <section className="card"><span className="small muted">"{q}" 찾는 중… 자주 나오는 단어는 몇 초 걸려요.</span></section>}
      {err && <section className="card"><span className="small danger">{err}</span></section>}
      {hits && hits.length === 0 && <section className="card"><span className="small muted">"{q}"이(가) 나오는 구절이 없어요. 띄어쓰기를 바꿔 보거나 더 짧게 찾아보세요.</span></section>}

      {hits && hits.length > 0 && (
        <>
          <div className="row between px4"><span className="small muted">"{q}" · {hits.length.toLocaleString()}구절</span></div>
          {books.length > 1 && (
            <div className="chips" role="group" aria-label="책으로 좁히기">
              <button className="chip" aria-pressed={book === 0} onClick={() => { setBook(0); setShown(PAGE); }}>전체</button>
              {books.map((x) => <button key={x.b} className="chip" aria-pressed={book === x.b} onClick={() => { setBook(x.b); setShown(PAGE); }}>{x.name} {x.n}</button>)}
            </div>
          )}
          <section className="card list">
            {list.slice(0, shown).map((h) => (
              <Link key={h.code} to={`/bible/${h.book}/${h.chapter}?v=${h.code}`} state={{ from: 'search' }} className="list-row nodeco inherit search-hit">
                <span className="f1 min0">
                  <span className="tiny bold accent-ink block">{h.bookName} {h.chapter}:{h.paragraph}</span>
                  <span className="fs15"><Marked text={h.sentence} q={q} /></span>
                </span>
              </Link>
            ))}
          </section>
          {list.length > shown && <button className="btn soft" onClick={() => setShown(shown + PAGE)}>더 보기 ({(list.length - shown).toLocaleString()}구절 남음)</button>}
        </>
      )}
    </main>
  );
}
