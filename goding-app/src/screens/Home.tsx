import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CLASSES, SCORES, STUDENTS } from '../api/mock';
import { personOf, useApp, useDerived } from '../store/AppStore';
import { dateKey, readingFor } from '../lib/mccheyne';
import { fmt1, rank, studyScore, wordScore, wordScoreWithOneMore } from '../lib/scoring';
import { Icon } from '../components/Icon';
import { className, nameLabel, WEEKDAYS } from '../components/ui';
import { InstallCard } from '../components/InstallCard';
import { prefetchReadings } from '../api/jbch';

const READ_BADGES = [10, 30, 50, 100, 200, 300, 365];

export function Home() {
  const { s, toast } = useApp();
  const { doneToday, streak, studySec } = useDerived();
  const nav = useNavigate();
  const [kind, setKind] = useState<'word' | 'study'>('word');
  const u = s.user!;
  const now = new Date();
  const chapters = readingFor(now);
  const doneIdx = s.readDone[dateKey(now)] ?? [];
  const next = chapters.findIndex((_, i) => !doneIdx.includes(i));
  const myClass = SCORES.find((c) => c.classId === u.classId);
  const ranked = kind === 'word'
    ? rank(SCORES, wordScore, (x) => x.participatingRead).map((x) => [x.classId, wordScore(x)] as const)
    : rank(SCORES, studyScore, (x) => x.participatingStudy).map((x) => [x.classId, studyScore(x)] as const);
  const members = CLASSES.find((c) => c.id === u.classId)?.members ?? 0;
  const readToday = Math.min(members, 5);
  const nextBadge = READ_BADGES.find((n) => n > streak);
  const me = nameLabel(personOf(u));
  const birthday = STUDENTS[3];
  // Save today's four readings for offline reading.
  useEffect(() => { prefetchReadings(chapters); }, [chapters[0].ref]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <main className="page">
      <div className="topbar">
        <span className="title">고등부</span>
        <span className="small muted">{me.main}{me.sub ? ` · ${me.sub}` : ''}</span>
      </div>

      <section className="card stack" style={{ gap: 14 }}>
        <div className="row between">
          <span className="label">오늘의 맥체인</span>
          <span className="tiny muted">{now.getMonth() + 1}월 {now.getDate()}일 {WEEKDAYS[now.getDay()]}</span>
        </div>
        <div className="row" style={{ alignItems: 'baseline', gap: 6 }}>
          <span className="big num">{doneToday}</span>
          <span style={{ fontSize: 20, color: 'var(--faint)', fontWeight: 600 }}>/ 4장</span>
        </div>
        <div className="segbar" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }} aria-hidden="true">
          {chapters.map((c, i) => <span key={c.ref} className={doneIdx.includes(i) ? 'on' : ''} />)}
        </div>
        <div className="small muted">
          {next === -1 ? '오늘 4장을 모두 읽었어요' : <>다음 읽을 장 · <b style={{ color: 'var(--ink)', fontWeight: 600 }}>{chapters[next].ref}</b></>}
        </div>
        <button className="btn full" onClick={() => nav(next === -1 ? '/bible' : `/read/${next}`)}>
          {next === -1 ? '오늘 읽은 말씀 보기' : doneToday === 0 ? '읽기 시작' : '이어서 읽기'}
        </button>
      </section>

      <div className="grid2">
        <Link to="/more/badges" className="card tight stack" style={{ gap: 6, textDecoration: 'none', color: 'inherit' }}>
          <span className="small muted">연속 읽기</span>
          <span className="mid num">{streak}일</span>
          <span className="tiny blue bold">{nextBadge ? `${nextBadge === 365 ? '1년' : `${nextBadge}일`} 배지까지 ${nextBadge - streak}일` : '연속 배지 모두 받음'}</span>
        </Link>
        <Link to="/study" className="card tight stack" style={{ gap: 6, textDecoration: 'none', color: 'inherit' }}>
          <span className="small muted">오늘 공부</span>
          <span className="mid num">{Math.floor(studySec / 3600)}시간 {Math.floor((studySec % 3600) / 60)}분</span>
          <span className="tiny muted">{s.study.runningSince ? <b className="blue">공부 중</b> : '타이머 열기 ›'}</span>
        </Link>
      </div>

      <InstallCard />

      {u.classId && (
        <section className="card stack">
          <div className="row between">
            <h3>{className(u.classId)} 오늘</h3>
            <span className="small muted num">{readToday} / {members}명 읽음</span>
          </div>
          <div className="bar"><i style={{ width: `${members ? (readToday / members) * 100 : 0}%` }} /></div>
          <button className="btn soft" onClick={() => toast(`아직 안 읽은 ${members - readToday}명에게 알림을 보냈어요`)}>
            아직 안 읽은 {members - readToday}명에게 알리기
          </button>
          <span className="tiny muted">누가 보냈는지는 표시되지 않아요.</span>
        </section>
      )}

      <section className="card stack" style={{ gap: 8 }}>
        <div className="row between" style={{ marginBottom: 4 }}>
          <h3>11월 분반 레이스</h3>
          <span className="tiny muted">D-3</span>
        </div>
        <div className="seg" role="group" aria-label="부문" style={{ marginBottom: 6 }}>
          <button aria-pressed={kind === 'word'} onClick={() => setKind('word')}>말씀왕</button>
          <button aria-pressed={kind === 'study'} onClick={() => setKind('study')}>열공왕</button>
        </div>
        {ranked.map(([id, score], i) => (
          <div key={id} className={`rank-row ${id === u.classId ? 'mine' : ''}`}>
            <span className={`rank-no ${i === 0 ? 'first' : ''}`}>{i + 1}</span>
            <span style={{ flex: 1 }}>{className(id)}{id === u.classId ? ' · 우리' : ''}</span>
            <span className="num" style={{ fontWeight: 600 }}>{fmt1(score)}점</span>
          </div>
        ))}
        {kind === 'word' && myClass && (
          <div className="small" style={{ color: 'var(--ink-2)', borderTop: '1px solid var(--sunk)', paddingTop: 12, marginTop: 4 }}>
            한 명만 더 참여하면 <b className="blue">{fmt1(wordScoreWithOneMore(myClass))}점</b>으로 올라가요
          </div>
        )}
        {kind === 'study' && <div className="tiny muted" style={{ paddingTop: 4 }}>점수 = 1인 평균 공부 시간 × 참여 비율</div>}
      </section>

      <section className="card" style={{ padding: '6px 20px' }}>
        <Link to="/board" className="list-row">
          <span style={{ flex: 1 }}><span className="tiny muted">공지</span><br /><span className="name">12월 겨울 수련회 신청 안내</span></span>
          <Icon name="next" size={18} />
        </Link>
        <Link to="/board?tab=prayer" className="list-row">
          <span style={{ flex: 1 }}><span className="tiny muted">오늘 생일</span><br /><span className="name">{birthday.who.name}</span> <span className="name-sub">· {className(birthday.who.classId)}</span></span>
          <Icon name="next" size={18} />
        </Link>
        <div className="list-row">
          <span style={{ flex: 1 }}><span className="tiny muted">이번 주 시험</span><br /><span className="small">고1형제A 4명 · 고2자매A 3명 · 고3형제A 5명</span></span>
        </div>
      </section>
    </main>
  );
}
