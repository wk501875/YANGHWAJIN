import { useEffect, useState } from 'react';
import * as tov from '../api/tov';

/** 사전 한 항목: 단어 · 영어 · 한자, 그리고 설명. */
export function DicEntry({ w }: { w: tov.DicWord }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setText(null);
    tov.dicText(w.id).then((t) => live && setText(t)).catch(() => live && setText(''));
    return () => { live = false; };
  }, [w.id]);
  return (
    <div className="stack g6">
      <div className="row g6 wrap items-baseline">
        <b className="fs18">{w.word}</b>
        {w.eng && <span className="small muted">{w.eng}{w.eng2 ? ` · ${w.eng2}` : ''}</span>}
        {w.hanja && <span className="small muted">{w.hanja}</span>}
      </div>
      {text === null ? <span className="small muted">불러오는 중…</span>
        : text ? <p className="dic-text">{text}</p>
          : <span className="small muted">설명을 불러오지 못했어요.</span>}
    </div>
  );
}

/** 구절 아래 단어를 누르면 그 자리에 펼쳐지는 사전 설명 (토브성경처럼). */
export function DicInline({ word, onClose }: { word: string; onClose: () => void }) {
  const [res, setRes] = useState<{ exact: boolean; list: tov.DicWord[] } | null>(null);
  useEffect(() => {
    let live = true;
    setRes(null);
    tov.dicByWord(word).then((r) => live && setRes(r)).catch(() => live && setRes({ exact: true, list: [] }));
    return () => { live = false; };
  }, [word]);
  return (
    <div className="dic-inline" role="region" aria-label={`성경사전 ${word}`}>
      {!res && <span className="small muted">불러오는 중…</span>}
      {res?.list.length === 0 && <span className="small muted">"{word}"은(는) 성경사전에 아직 없어요.</span>}
      {res && !res.exact && res.list.length > 0 && <span className="tiny muted">"{word}"과(와) 비슷한 단어예요.</span>}
      {res?.list.map((w, k) => <div key={w.id} className={k ? 'divided-top' : ''}><DicEntry w={w} /></div>)}
      <button type="button" className="dic-inline-close" onClick={onClose}>접기</button>
    </div>
  );
}
