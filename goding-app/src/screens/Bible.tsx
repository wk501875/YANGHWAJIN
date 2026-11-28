import { Link } from 'react-router-dom';
import { useApp, useDerived } from '../store/AppStore';
import { dateKey, readingFor } from '../lib/mccheyne';
import { Icon } from '../components/Icon';

export function Bible() {
  const { s } = useApp();
  const { doneToday, streak, monthChapters, sharedToday } = useDerived();
  const now = new Date();
  const chapters = readingFor(now);
  const done = s.readDone[dateKey(now)] ?? [];

  return (
    <main className="page">
      <div className="topbar"><span className="title">성경읽기</span><span className="small muted">{now.getMonth() + 1}월 {now.getDate()}일 맥체인</span></div>

      <section className="card" style={{ padding: '6px 20px' }}>
        {chapters.map((c, i) => {
          const on = done.includes(i);
          return (
            <Link key={c.ref} to={`/read/${i}`} className="list-row" style={{ padding: '16px 0' }}>
              <span style={{ width: 26, height: 26, borderRadius: 8, display: 'grid', placeItems: 'center', background: on ? 'var(--accent)' : 'var(--sunk)', color: '#fff', flex: 'none' }}>
                {on && <Icon name="check" size={15} stroke={3} />}
              </span>
              <span style={{ flex: 1 }}>
                <span style={{ fontSize: 17, fontWeight: 600, color: on ? 'var(--muted)' : 'var(--ink)' }}>{c.ref}</span>
                <span className="tiny muted" style={{ display: 'block' }}>{i < 2 ? '가정' : '개인'} 읽기 {i % 2 + 1}</span>
              </span>
              <span className="small muted">{on ? '읽음' : '읽기'}</span>
              <Icon name="next" size={18} />
            </Link>
          );
        })}
      </section>

      <div className="grid2">
        <section className="card tight stack" style={{ gap: 4 }}><span className="small muted">오늘</span><span className="mid num">{doneToday} / 4장</span></section>
        <section className="card tight stack" style={{ gap: 4 }}><span className="small muted">연속</span><span className="mid num">{streak}일</span></section>
        <section className="card tight stack" style={{ gap: 4 }}><span className="small muted">이번 달</span><span className="mid num">{monthChapters}장</span></section>
        <section className="card tight stack" style={{ gap: 4 }}><span className="small muted">하이라이트</span><span className="mid num">{Object.keys(s.highlights).length}개</span></section>
      </div>
      <section className="card tight row between">
        <span className="small">오늘 카톡 공유</span>
        <span className={`tag ${sharedToday ? 'blue' : ''}`}>{sharedToday ? '완료 · 말씀왕 +1점' : '아직'}</span>
      </section>
      <p className="tiny muted" style={{ margin: '0 6px' }}>구절을 누르면 형광펜, 복사, 카톡 공유를 할 수 있어요. 공유는 하루 1번까지 분반 말씀왕 점수에 들어가요.</p>
    </main>
  );
}
