import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import * as data from '../api/data';
import { useRemote } from '../lib/useRemote';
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
  const { data: scoresData, error: scoresErr, loading: scoresLoading, reload: reloadScores } = useRemote(data.classScores, []);
  const scores = scoresData;
  const { data: classNow } = useRemote(() => (u.classId ? data.classToday(u.classId) : Promise.resolve({ done: 0, members: 0 })), { done: 0, members: 0 }, [u.classId, doneToday]);
  const { data: birthdays } = useRemote(data.birthdaysToday, []);
  const { data: exams } = useRemote(data.examsThisWeek, []);
  const { data: unread } = useRemote(data.unreadCount, 0);
  const { data: awards } = useRemote(data.recentAwards, []);
  const { data: notices } = useRemote(() => data.live() ? data.listPosts('notice', personOf(u).userid) : Promise.resolve([]), []);
  const daysLeft = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate();
  const myClass = scores.find((c) => c.classId === u.classId);
  const ranked = kind === 'word'
    ? rank(scores, wordScore, (x) => x.participatingRead).map((x) => [x.classId, wordScore(x)] as const)
    : rank(scores, studyScore, (x) => x.participatingStudy).map((x) => [x.classId, studyScore(x)] as const);
  // Early in the month every class is at 0: a "1위 0.0점" list would be arbitrary, so explain instead.
  const allZero = ranked.length > 0 && ranked.every(([, v]) => v === 0);
  const members = classNow.members;
  const readToday = classNow.done;
  const nextBadge = READ_BADGES.find((n) => n > streak);
  const me = nameLabel(personOf(u));
  // Save today's four readings for offline reading.
  useEffect(() => { prefetchReadings(chapters); }, [chapters[0].ref]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <main className="page">
      <div className="topbar">
        <div style={{ minWidth: 0 }}>
          <span className="title">고등부</span>
          <div className="tiny muted">{me.main}{me.sub ? ` · ${me.sub}` : ''}</div>
        </div>
        <div className="row" style={{ gap: 2 }}>
          <Link to="/more/calendar" className="circle-btn" aria-label="고등부 달력"><Icon name="calendar" /></Link>
          <Link to="/notifications" className="circle-btn" aria-label={unread ? `알림 ${unread}개` : '알림'} style={{ position: 'relative' }}>
            <Icon name="bell" />
            {unread > 0 && <span className="num" style={{ position: 'absolute', top: 4, right: 4, minWidth: 16, height: 16, padding: '0 4px', borderRadius: 8, background: 'var(--danger)', color: '#fff', fontSize: 10, fontWeight: 700, display: 'grid', placeItems: 'center' }}>{unread > 9 ? '9+' : unread}</span>}
          </Link>
        </div>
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
          {doneToday === 0 && '하루 1장만 읽어도 분반 점수와 연속 읽기에 들어가요. '}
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
          <button className="btn soft" disabled={members - readToday <= 0} onClick={() => data.nudgeClass().then((n) => toast(n ? `아직 안 읽은 ${n}명에게 알림을 보냈어요` : '모두 읽었어요!')).catch((e) => toast(e.message))}>
            아직 안 읽은 {members - readToday}명에게 알리기
          </button>
          <span className="tiny muted">누가 보냈는지는 표시되지 않아요. 하루에 한 번 보낼 수 있어요.</span>
        </section>
      )}

      {awards.length > 0 && (
        <section className="card stack" style={{ gap: 6 }}>
          <h3>{Number(awards[0].month.slice(5, 7))}월 시상</h3>
          {awards.map((a) => <div key={a.category} className="row between small"><span>{a.category === 'word' ? '말씀왕' : '열공왕'}</span><b>{className(a.classId)}{a.classId === u.classId ? ' · 우리 반' : ''}</b></div>)}
        </section>
      )}

      <section className="card stack" style={{ gap: 8 }}>
        <div className="row between" style={{ marginBottom: 4 }}>
          <h3>{now.getMonth() + 1}월 분반 레이스</h3>
          <span className="tiny muted">{daysLeft === 0 ? '오늘 마감' : `D-${daysLeft}`}</span>
        </div>
        <div className="seg" role="group" aria-label="부문" style={{ marginBottom: 6 }}>
          <button aria-pressed={kind === 'word'} onClick={() => setKind('word')}>말씀왕</button>
          <button aria-pressed={kind === 'study'} onClick={() => setKind('study')}>열공왕</button>
        </div>
        {scoresErr && ranked.length === 0 && <div className="small" style={{ padding: '8px 0', color: 'var(--danger)' }}>순위를 불러오지 못했어요. <button className="linkbtn" onClick={reloadScores}>다시 시도</button></div>}
        {scoresLoading && ranked.length === 0 && !scoresErr && <div className="small muted" style={{ padding: '8px 0' }}>순위를 불러오는 중…</div>}
        {!scoresErr && !scoresLoading && ranked.length === 0 && <div className="small muted" style={{ padding: '8px 0' }}>이번 달 기록이 아직 없어요. 맥체인을 읽으면 순위가 생겨요.</div>}
        {!scoresErr && !scoresLoading && allZero && <div className="small muted" style={{ padding: '8px 0' }}>{kind === 'word' ? '한 달에 4일 이상 읽은 친구가 생기면 순위가 시작돼요.' : '한 달에 4일 이상(하루 10분 이상) 공부한 친구가 생기면 순위가 시작돼요.'}</div>}
        {!allZero && ranked.map(([id, score], i) => (
          <div key={id} className={`rank-row ${id === u.classId ? 'mine' : ''}`}>
            <span className={`rank-no ${i === 0 ? 'first' : ''}`}>{i + 1}</span>
            <span style={{ flex: 1 }}>{className(id)}{id === u.classId ? ' · 우리' : ''}</span>
            <span className="num" style={{ fontWeight: 600 }}>{fmt1(score)}점</span>
          </div>
        ))}
        {kind === 'word' && myClass && (
          <div className="small" style={{ color: 'var(--ink-2)', borderTop: '1px solid var(--sunk)', paddingTop: 12, marginTop: 4 }}>
            한 명만 더 참여하면 <b className="blue">{fmt1(wordScoreWithOneMore(myClass))}점</b>으로 올라가요
            <div className="tiny muted" style={{ paddingTop: 4 }}>하루 1장부터 점수에 들어가요. 점수 = (1인 평균 읽은 장 + 공유) × 참여 비율, 한 달에 4일 이상 읽으면 참여예요.</div>
          </div>
        )}
        {kind === 'study' && <div className="tiny muted" style={{ paddingTop: 4 }}>점수 = (1인 평균 공부 시간 + 목표 보너스) × 참여 비율</div>}
      </section>

      <section className="card" style={{ padding: '6px 20px' }}>
        <Link to="/board" className="list-row">
          <span style={{ flex: 1, minWidth: 0 }}><span className="tiny muted">공지</span><br /><span className="name">{notices[0]?.title ?? (data.live() ? '새 공지가 없어요' : '12월 겨울 수련회 신청 안내')}</span></span>
          <Icon name="next" size={18} />
        </Link>
        {birthdays.length > 0 && (
          <Link to="/board?tab=prayer" className="list-row">
            <span style={{ flex: 1 }}><span className="tiny muted">오늘 생일</span><br />{birthdays.map((b, k) => <span key={b.userid}>{k > 0 && ', '}<span className="name">{b.name}</span> <span className="name-sub">· {className(b.classId)}</span></span>)}</span>
            <Icon name="next" size={18} />
          </Link>
        )}
        {exams.length > 0 && (
          <div className="list-row">
            <span style={{ flex: 1 }}><span className="tiny muted">이번 주 시험</span><br /><span className="small">{exams.map((x) => `${className(x.classId)} ${x.n}명`).join(' · ')}</span></span>
          </div>
        )}
      </section>
    </main>
  );
}
