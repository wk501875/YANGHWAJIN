import { Link, useSearchParams } from 'react-router-dom';
import { useApp, useDerived } from '../store/AppStore';
import { dateKey, fromKey, readingFor } from '../lib/mccheyne';
import { Icon } from '../components/Icon';
import { BibleTabs } from '../components/BibleTabs';
import { shareRange } from '../lib/share';
import { WEEKDAYS } from '../components/ui';
import { useRemote } from '../lib/useRemote';
import * as jbch from '../api/jbch';

const label = (d: Date) => `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAYS[d.getDay()]})`;
const shift = (key: string, n: number) => { const d = fromKey(key); d.setDate(d.getDate() + n); return dateKey(d); };

export function Bible() {
  const { s, toast } = useApp();
  const { streak, monthChapters, sharedToday } = useDerived();
  const [params, setParams] = useSearchParams();
  const todayKey = dateKey(new Date());
  const day = /^\d{4}-\d{2}-\d{2}$/.test(params.get('d') ?? '') ? params.get('d')! : todayKey;
  const isToday = day === todayKey;
  const q = isToday ? '' : `?d=${day}`;
  const chapters = readingFor(fromKey(day));
  const done = s.readDone[day] ?? [];
  // 말씀 영상이 있는 장 (못 불러오면 표시만 안 해요)
  const { data: videoCounts } = useRemote(() => Promise.all(chapters.map((c) => jbch.chapterVideos(c).then((v) => v.length).catch(() => 0))), [0, 0, 0, 0], [day]);
  const go = (key: string) => setParams(key === todayKey ? {} : { d: key }, { replace: true });

  // 밀린 읽기: the last 7 days before today that are not finished (exam days excluded).
  const started = s.startedOn ?? (Object.keys(s.readDone).sort()[0] || todayKey);
  const missed = Array.from({ length: 7 }, (_, k) => shift(todayKey, -(k + 1)))
    .filter((key) => key >= started && !s.exams.some((e) => key >= e.start && key <= e.end))
    .map((key) => ({ key, left: 4 - (s.readDone[key]?.length ?? 0) }))
    .filter((x) => x.left > 0);
  const missedTotal = missed.reduce((n, x) => n + x.left, 0);

  return (
    <main className="page">
      <BibleTabs on="/bible" />
      <Link to="/bible/search" className="search-entry nodeco"><Icon name="search" size={18} /> 성경에서 단어 찾기</Link>

      <section className="card stack g4 day-card">
        <div className="row between px4 pb4">
          <button className="circle-btn" onClick={() => go(shift(day, -1))} aria-label="전날"><Icon name="back" /></button>
          <div className="center">
            <div className="bold fs17">{label(fromKey(day))}</div>
            <div className="tiny muted">{isToday ? '오늘' : <button className="btn sm soft compact" onClick={() => go(todayKey)}>오늘로</button>}</div>
          </div>
          <button className="circle-btn" onClick={() => go(shift(day, 1))} aria-label="다음 날"><Icon name="next" /></button>
        </div>
        <div className="px8">
          {chapters.map((c, i) => {
            const on = done.includes(i);
            return (
              <Link key={i} to={`/read/${i}${q}`} state={{ fromBible: true }} className="list-row roomy">
                <span className={`check-box ${on ? 'on' : ''}`} aria-hidden="true">
                  {on && <Icon name="check" size={15} stroke={3} />}
                </span>
                <span className="f1 min0">
                  <span className={`fs17 semi ${on ? 'ink-muted' : 'ink'}`}>{c.ref}</span>
                  <span className="tiny muted block">{i < 2 ? '가정' : '개인'} 읽기 {i % 2 + 1}{videoCounts[i] > 0 && <span className="tag ml6"><Icon name="play" size={11} /> 영상</span>}</span>
                </span>
                <span className="small muted">{on ? '읽음' : '읽기'}</span>
                <Icon name="next" size={18} />
              </Link>
            );
          })}
        </div>
        <div className="pt4 px8 pb8">
          <button className="btn soft full" onClick={async () => {
            const r = await shareRange(chapters.map((c) => c.ref), fromKey(day));
            if (r === 'copied') toast('복사했어요. 카톡방에 붙여 넣어 보내세요');
            else if (r === 'failed') toast('공유가 막혀 있어요. 잠시 뒤 다시 해 주세요');
          }}><Icon name="share" /> 카톡방에 {isToday ? '오늘' : '이날'} 범위 공유</button>
        </div>
      </section>

      {missedTotal > 0 && (
        <section className="card stack g4">
          <div className="row between"><h3>밀린 읽기</h3><span className="small muted">최근 7일 · {missedTotal}장</span></div>
          {missed.map((x) => (
            <button key={x.key} className="list-row row-btn" onClick={() => { go(x.key); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
              <span className="f1">{label(fromKey(x.key))}</span>
              <span className="tag">{x.left}장 남음</span>
              <Icon name="next" size={18} />
            </button>
          ))}
          <span className="tiny muted">밀린 장을 읽어도 그 날짜의 기록으로 들어가요. 시험 기간으로 등록한 날은 빠져요.</span>
        </section>
      )}

      <div className="grid2">
        <section className="card tight stack g4"><span className="small muted">연속</span><span className="mid num">{streak}일</span></section>
        <section className="card tight stack g4"><span className="small muted">이번 달</span><span className="mid num">{monthChapters}장</span></section>
      </div>
      <section className="card tight row between">
        <span className="small">오늘 구절 카톡 공유</span>
        <span className={`tag ${sharedToday ? 'blue' : ''}`}>{sharedToday ? '완료 · 말씀 랭킹 +1점' : '아직'}</span>
      </section>
      <p className="tiny muted hint">
        읽다가 구절을 골라 카톡으로 공유하면 하루 1번 말씀 랭킹 점수에 들어가요. 위의 범위 공유는 점수에 들어가지 않아요.<br />
        읽기표 출처: <a className="inherit" href="https://github.com/willswire/mcheyne" target="_blank" rel="noreferrer">willswire/mcheyne</a> (Apache 2.0)
      </p>
    </main>
  );
}
