import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as data from '../api/data';
import { useRemote } from '../lib/useRemote';
import { personOf, useApp, useDerived } from '../store/AppStore';
import { dateKey, readingFor } from '../lib/mccheyne';
import { fmt1, rank, studyRows, studyScore, wordScore, wordScoreWithOneMore } from '../lib/scoring';
import { Icon } from '../components/Icon';
import { className, nameLabel, WEEKDAYS } from '../components/ui';
import { InstallCard } from '../components/InstallCard';
import { prefetchReadings } from '../api/jbch';

const READ_BADGES = [10, 30, 50, 100, 200, 300, 365];

export function Home() {
  const { s, toast } = useApp();
  const { doneToday, streak, studySec } = useDerived();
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
  const { data: duties } = useRemote(() => (u.role === 'officer' && data.live() ? data.myDuties(u.username) : Promise.resolve([])), [], [u.username, u.role]);
  const daysLeft = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate();
  const myClass = scores.find((c) => c.classId === u.classId);
  const ranked = kind === 'word'
    ? rank(scores, wordScore, (x) => x.participatingRead).map((x) => [x.classId, wordScore(x), x.name] as const)
    : rank(studyRows(scores), studyScore, (x) => x.participatingStudy).map((x) => [x.classId, studyScore(x), x.name] as const);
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
        <div className="min0">
          <span className="title">고등부</span>
          <div className="tiny muted">{me.main}{me.sub ? ` · ${me.sub}` : ''}</div>
        </div>
        <div className="row g2">
          <Link to="/more/calendar" className="circle-btn" aria-label="고등부 달력"><Icon name="calendar" /></Link>
          <Link to="/notifications" className="circle-btn rel" aria-label={unread ? `알림 ${unread}개` : '알림'}>
            <Icon name="bell" />
            {unread > 0 && <span className="num count-badge">{unread > 9 ? '9+' : unread}</span>}
          </Link>
        </div>
      </div>

      <section className="card stack g14">
        <div className="row between">
          <span className="label">오늘의 맥체인</span>
          <span className="tiny muted">{now.getMonth() + 1}월 {now.getDate()}일 {WEEKDAYS[now.getDay()]}</span>
        </div>
        <div className="row items-baseline g6">
          <span className="big num">{doneToday}</span>
          <span className="unit">/ 4장</span>
        </div>
        <div className="segbar cols4" aria-hidden="true">
          {chapters.map((c, i) => <span key={c.ref} className={doneIdx.includes(i) ? 'on' : ''} />)}
        </div>
        <div className="small muted">
          {doneToday === 0 && '하루 1장만 읽어도 분반 점수와 연속 읽기에 들어가요. '}
          {next === -1 ? '오늘 4장을 모두 읽었어요' : <>다음 읽을 장 · <b className="ink semi">{chapters[next].ref}</b></>}
        </div>
        <Link className="btn full" to={next === -1 ? '/bible' : `/read/${next}`}>
          {next === -1 ? '오늘 읽은 말씀 보기' : doneToday === 0 ? '읽기 시작' : '이어서 읽기'}
        </Link>
      </section>

      <div className="grid2">
        <Link to="/more/badges" className="card tight stack g6 nodeco inherit">
          <span className="small muted">연속 읽기</span>
          <span className="mid num">{streak}일</span>
          <span className="tiny blue bold">{nextBadge ? `${nextBadge === 365 ? '1년' : `${nextBadge}일`} 배지까지 ${nextBadge - streak}일` : '연속 배지 모두 받음'}</span>
        </Link>
        <Link to="/study" className="card tight stack g6 nodeco inherit">
          <span className="small muted">오늘 공부</span>
          <span className="mid num">{Math.floor(studySec / 3600)}시간 {Math.floor((studySec % 3600) / 60)}분</span>
          <span className="tiny muted">{s.study.runningSince ? <b className="blue">공부 중</b> : '타이머 열기 ›'}</span>
        </Link>
      </div>

      {duties.length > 0 && (
        <Link to="/more/officer" className="card tight stack g6 nodeco inherit">
          <span className="small muted">이번 주 내 당번</span>
          {duties.map((d) => <div key={d.when + d.what} className="row between"><span className="semi">{d.what}</span><span className="small muted num">{d.when}</span></div>)}
          <span className="tiny blue bold">당번표 보기 ›</span>
        </Link>
      )}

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
        <section className="card stack g6">
          <h3>{Number(awards[0].month.slice(5, 7))}월 시상</h3>
          {awards.map((a) => <div key={a.category} className="row between small"><span>{a.category === 'word' ? '말씀왕' : '열공왕'}</span><b>{className(a.classId)}{a.classId === u.classId ? ' · 우리 반' : ''}</b></div>)}
        </section>
      )}

      <section className="card stack g8">
        <div className="row between mb4">
          <h3>{now.getMonth() + 1}월 분반 레이스</h3>
          <span className="tiny muted">{daysLeft === 0 ? '오늘 마감' : `D-${daysLeft}`}</span>
        </div>
        <div className="seg mb6" role="group" aria-label="부문">
          <button aria-pressed={kind === 'word'} onClick={() => setKind('word')}>말씀왕</button>
          <button aria-pressed={kind === 'study'} onClick={() => setKind('study')}>열공왕</button>
        </div>
        {scoresErr && ranked.length === 0 && <div className="small py8 danger">순위를 불러오지 못했어요. <button className="linkbtn" onClick={reloadScores}>다시 시도</button></div>}
        {scoresLoading && ranked.length === 0 && !scoresErr && <div className="small muted py8">순위를 불러오는 중…</div>}
        {!scoresErr && !scoresLoading && ranked.length === 0 && <div className="small muted py8">이번 달 기록이 아직 없어요. 맥체인을 읽으면 순위가 생겨요.</div>}
        {!scoresErr && !scoresLoading && allZero && <div className="small muted py8">{kind === 'word' ? '한 달에 4일 이상 읽은 친구가 생기면 순위가 시작돼요.' : '한 달에 4일 이상(하루 10분 이상) 공부한 친구가 생기면 순위가 시작돼요.'}</div>}
        {!allZero && ranked.map(([id, score, name], i) => (
          <div key={id} className={`rank-row ${id === u.classId ? 'mine' : ''}`}>
            <span className={`rank-no ${i === 0 ? 'first' : ''}`}>{i + 1}</span>
            <span className="f1">{name ?? className(id)}{id === u.classId ? ' · 우리' : ''}</span>
            <span className="num semi">{fmt1(score)}점</span>
          </div>
        ))}
        {kind === 'word' && myClass && (
          <div className="small card-foot">
            한 명만 더 참여하면 <b className="blue">{fmt1(wordScoreWithOneMore(myClass))}점</b>으로 올라가요
            <div className="tiny muted pt4">하루 1장부터 점수에 들어가요. 점수 = (1인 평균 읽은 장 + 공유 + 출석 보너스) × 참여 비율. 토요교제·주일에 1번 출석할 때마다 2점이 더해지고, 한 달에 4일 이상 읽으면 참여예요.</div>
          </div>
        )}
        {kind === 'study' && <div className="tiny muted pt4">점수 = (1인 평균 공부 시간 + 목표 보너스) × 참여 비율</div>}
      </section>

      <section className="card list">
        <Link to="/board" className="list-row">
          <span className="f1 min0"><span className="tiny muted">공지</span><br /><span className="name">{notices[0]?.title ?? (data.live() ? '새 공지가 없어요' : '12월 겨울 수련회 신청 안내')}</span></span>
          <Icon name="next" size={18} />
        </Link>
        {birthdays.length > 0 && (
          <Link to="/board?tab=prayer" className="list-row">
            <span className="f1"><span className="tiny muted">오늘 생일</span><br />{birthdays.map((b, k) => <span key={b.userid}>{k > 0 && ', '}<span className="name">{b.name}</span> <span className="name-sub">· {className(b.classId)}</span></span>)}</span>
            <Icon name="next" size={18} />
          </Link>
        )}
        {exams.length > 0 && (
          <div className="list-row">
            <span className="f1"><span className="tiny muted">이번 주 시험</span><br /><span className="small">{exams.map((x) => `${className(x.classId)} ${x.n}명`).join(' · ')}</span></span>
          </div>
        )}
      </section>
    </main>
  );
}
