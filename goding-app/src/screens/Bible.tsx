import { Link } from 'react-router-dom';
import { useApp, useDerived } from '../store/AppStore';
import { dateKey, readingFor } from '../lib/mccheyne';
import { TILE_GRADIENTS } from '../components/fun';
import { PageHead } from '../components/ui';

export function Bible() {
  const { s } = useApp();
  const { doneToday, streak, monthChapters, sharedToday } = useDerived();
  const now = new Date();
  const chapters = readingFor(now);
  const done = s.readDone[dateKey(now)] ?? [];

  return (
    <main className="page">
      <PageHead eyebrow={`${now.getMonth() + 1}월 ${now.getDate()}일`} title="맥체인 성경읽기" right={<span className="tag warm num">{doneToday} / 4</span>} />

      <div className="chap-grid">
        {chapters.map((c, i) => {
          const on = done.includes(i);
          return (
            <Link key={c.ref} to={`/read/${i}`} className={`chap-tile ${on ? 'done' : ''}`} style={{ background: TILE_GRADIENTS[i] }}>
              <span className="glass" style={{ alignSelf: 'flex-start' }}>{i < 2 ? '가정' : '개인'} {i + 1}</span>
              <span className="t">{c.ref}</span>
              <span className="small" style={{ opacity: .9 }}>{on ? '읽음 · 다시 보기' : '읽으러 가기 ›'}</span>
            </Link>
          );
        })}
      </div>

      <div className="grid2">
        <section className="card"><div className="small muted">이번 달</div><div className="display num" style={{ fontSize: 26 }}>{monthChapters}장</div></section>
        <section className="card"><div className="small muted">연속</div><div className="display num" style={{ fontSize: 26 }}>{streak}일</div></section>
      </div>
      <section className="card stack">
        <div className="row between small"><span>오늘 카톡 공유</span><b>{sharedToday ? '완료 · 말씀왕 +1점' : '아직이에요'}</b></div>
        <div className="row between small"><span>내 하이라이트</span><b className="num">{Object.keys(s.highlights).length}개</b></div>
        <div className="row between small"><span>밀린 읽기</span><b>0장</b></div>
      </section>
      <p className="tiny muted" style={{ margin: '0 4px' }}>구절을 누르면 형광펜, 복사, 카톡 공유를 할 수 있어요. 공유는 하루 1번까지 분반 말씀왕 점수에 들어가요.</p>
    </main>
  );
}
