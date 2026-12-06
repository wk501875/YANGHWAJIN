import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import * as tov from '../api/tov';
import { DicEntry } from '../components/Dic';
import { PageHead } from '../components/ui';
import { BibleTabs } from '../components/BibleTabs';
import { Icon } from '../components/Icon';

const PAGE = 60;
const INITIALS = 'ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎ';
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const BASE: Record<string, string> = { ㄲ: 'ㄱ', ㄸ: 'ㄷ', ㅃ: 'ㅂ', ㅆ: 'ㅅ', ㅉ: 'ㅈ' };
/** 첫 글자의 초성 (된소리는 예사소리로): 토브성경처럼 ㄱㄴㄷ으로 둘러보기 */
const initialOf = (word: string) => { const c = word.charCodeAt(0) - 0xac00; if (c < 0 || c > 11171) return ''; const ch = CHO[Math.floor(c / 588)]; return BASE[ch] ?? ch; };

/** 성경사전: 단어(한글·영어·한자)로 찾고, 누르면 설명을 보여 줘요. */
export function BibleDic() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const ini = params.get('c') ?? '';
  const id = Number(params.get('id')) || 0;
  const [all, setAll] = useState<tov.DicWord[] | null>(null);
  const [hits, setHits] = useState<tov.DicWord[]>([]);
  const [err, setErr] = useState(false);
  const [shown, setShown] = useState(PAGE);

  useEffect(() => { tov.dicIndex().then(setAll).catch(() => setErr(true)); }, []);
  useEffect(() => setShown(PAGE), [ini]);
  useEffect(() => {
    setShown(PAGE);
    if (!q.trim()) { setHits([]); return; }
    let live = true;
    tov.dicSearch(q).then((h) => live && setHits(h));
    return () => { live = false; };
  }, [q]);

  const open = id ? all?.find((w) => w.id === id) : undefined;
  if (open) {
    return (
      <main className="page">
        <PageHead back title="성경사전" />
        <section className="card"><DicEntry w={open} /></section>
      </main>
    );
  }

  const list = q.trim() ? hits : ini && all ? all.filter((w) => initialOf(w.word) === ini) : [];
  return (
    <main className="page">
      <BibleTabs on="/bible/dic" />
      <input className="input" type="search" enterKeyHint="search" placeholder={`단어 ${all ? `${all.length.toLocaleString()}개 ` : ''}중에서 찾기 (예: 가나, 유월절)`} value={q}
        onChange={(e) => setParams(e.target.value ? { q: e.target.value } : {}, { replace: true })} aria-label="찾을 단어" />
      {err && <section className="card"><span className="small danger">사전을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.</span></section>}
      {!err && !all && <section className="card"><span className="small muted">사전을 불러오는 중…</span></section>}
      {all && q.trim() && list.length === 0 && <section className="card"><span className="small muted">"{q}"이(가) 들어간 단어가 없어요.</span></section>}
      {all && !q.trim() && (
        <div className="chips" role="group" aria-label="첫 글자로 둘러보기">
          {[...INITIALS].map((c) => <button key={c} className="chip" aria-pressed={ini === c} onClick={() => setParams(ini === c ? {} : { c }, { replace: true })}>{c}</button>)}
        </div>
      )}
      {all && !q.trim() && !ini && <span className="small muted px4">ㄱㄴㄷ을 눌러 둘러보거나 단어를 찾아보세요. 성경을 읽을 때 구절 아래 단어를 눌러도 바로 볼 수 있어요.</span>}
      {list.length > 0 && (
        <section className="card list">
          {list.slice(0, shown).map((w) => (
            <button key={w.id} className="list-row row-btn" onClick={() => setParams({ ...(q ? { q } : {}), ...(ini && !q ? { c: ini } : {}), id: String(w.id) })}>
              <span className="f1 min0"><span className="semi">{w.word}</span>{w.eng && <span className="small muted"> · {w.eng}</span>}{w.hanja && <span className="small muted"> · {w.hanja}</span>}
                {w.s && <span className="tiny muted block clamp2 mt4">{w.s}</span>}</span>
              <Icon name="next" size={16} />
            </button>
          ))}
        </section>
      )}
      {list.length > shown && <button className="btn soft" onClick={() => setShown(shown + PAGE)}>더 보기 ({(list.length - shown).toLocaleString()}개 남음)</button>}
    </main>
  );
}
