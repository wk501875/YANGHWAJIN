import { useEffect, useRef, useState } from 'react';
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

/** "1시간 5분", or just "25분" under an hour (keeps the stat on one line on small phones). */
function hm(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return h ? `${h}시간 ${m}분` : `${m}분`;
}

/** The class reminder goes out once a day; remember on this phone that it was sent today. */
const NUDGE_KEY = 'nudge:sent';
function sentToday(day: string): boolean {
  try { return localStorage.getItem(NUDGE_KEY) === day; } catch { return false; }
}
function markSent(day: string) {
  try { localStorage.setItem(NUDGE_KEY, day); } catch { /* storage blocked */ }
}

/** 앱 이름 공모전 기간에만 홈에 보여요. 공모전이 끝나면 false로 바꾸세요. */
const NAME_CONTEST = true;

export function Home() {
  const { s, toast } = useApp();
  const { doneToday, streak, studySec } = useDerived();
  const [kind, setKind] = useState<'word' | 'study'>('word');
  const [howOpen, setHowOpen] = useState(false);
  const [verseOpen, setVerseOpen] = useState(false);
  const u = s.user!;
  const now = new Date();
  const today = dateKey(now);
  const chapters = readingFor(now);
  const doneIdx = s.readDone[today] ?? [];
  const next = chapters.findIndex((_, i) => !doneIdx.includes(i));
  const { data: scores, error: scoresErr, loading: scoresLoading, reload: reloadScores } = useRemote(data.classScores, []);
  const classNow = useRemote(() => (u.classId ? data.classToday(u.classId) : Promise.resolve(null)), null as { done: number; members: number } | null, [u.classId, doneToday]);
  const { data: birthdays } = useRemote(data.birthdaysToday, []);
  const { data: exams } = useRemote(data.examsThisWeek, []);
  const { data: unread } = useRemote(data.unreadCount, 0);
  const { data: awards } = useRemote(data.recentAwards, []);
  const { data: verse } = useRemote(data.weeklyMemory, null);
  const staff = u.role === 'teacher' || u.role === 'admin';
  const todo = useRemote(() => (staff ? data.teacherTodo() : Promise.resolve(null)), null as data.TeacherTodo | null, [staff]);
  const { data: notices, loading: noticesLoading, error: noticesErr, reload: reloadNotices } = useRemote(() => data.live() ? data.listPosts('notice', personOf(u).userid) : Promise.resolve([]), []);
  const daysLeft = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate();
  const ranked = kind === 'word'
    ? rank(scores, wordScore, (x) => x.participatingRead).map((x) => ({ id: x.classId, score: wordScore(x), name: x.name }))
    : rank(studyRows(scores), studyScore, (x) => x.participatingStudy).map((x) => ({ id: x.classId, score: studyScore(x), name: x.name }));
  // Early in the month every class is at 0: a "1위 0.0점" list would be arbitrary, so explain instead.
  const allZero = ranked.length > 0 && ranked.every((r) => r.score === 0);
  const myClass = scores.find((c) => c.classId === u.classId);
  const myRank = ranked.findIndex((r) => r.id === u.classId);
  // "한 명만 더" only when one more member really raises the score.
  const oneMore = kind === 'word' && myClass && myClass.participatingRead < myClass.members && wordScoreWithOneMore(myClass) > wordScore(myClass)
    ? wordScoreWithOneMore(myClass) : null;
  const gapToFirst = myRank > 0 ? ranked[0].score - ranked[myRank].score : 0;
  const nextBadge = READ_BADGES.find((n) => n > streak);
  const me = nameLabel(personOf(u));
  const left = classNow.data ? classNow.data.members - classNow.data.done : 0;
  const [sent, setSent] = useState(() => sentToday(today));
  const [armed, setArmed] = useState(false);
  const armTimer = useRef<number>();
  useEffect(() => () => window.clearTimeout(armTimer.current), []);
  // Save today's four readings for offline reading.
  useEffect(() => { prefetchReadings(chapters); }, [chapters[0].ref]); // eslint-disable-line react-hooks/exhaustive-deps

  function nudge() {
    if (!armed) {
      setArmed(true);
      armTimer.current = window.setTimeout(() => setArmed(false), 4000);
      return;
    }
    window.clearTimeout(armTimer.current);
    setArmed(false);
    data.nudgeClass()
      .then((n) => { markSent(today); setSent(true); toast(n ? `아직 안 읽은 ${n}명에게 알림을 보냈어요` : '모두 읽었어요!'); })
      .catch((e: Error) => {
        if (/이미/.test(e.message)) { markSent(today); setSent(true); toast('오늘은 이미 알림을 보냈어요'); return; }
        toast(e.message || '알림을 보내지 못했어요. 잠시 후 다시 해 주세요');
      });
  }

  return (
    <main className="page">
      <div className="topbar">
        <div className="min0">
          <h1 className="title">고등부</h1>
          <div className="tiny muted">{me.main}{me.sub ? ` · ${me.sub}` : ''}</div>
        </div>
        <div className="row g2">
          <Link to="/more/calendar" className="circle-btn" aria-label="고등부 달력"><Icon name="calendar" /></Link>
          <Link to="/notifications" className="circle-btn rel" aria-label={unread ? `알림 ${unread}개` : '알림'}>
            <Icon name="bell" />
            {unread > 0 && <span className="num count-badge" aria-hidden="true">{unread > 9 ? '9+' : unread}</span>}
          </Link>
        </div>
      </div>

      {verse && (
        <button className="memory" aria-expanded={verseOpen} onClick={() => setVerseOpen(!verseOpen)}>
          <span className="memory-ref">이번 주 암송 · {verse.label}</span>
          <span className={`memory-text ${verseOpen ? '' : 'clamp2'}`}>{verse.text}</span>
        </button>
      )}

      {NAME_CONTEST && (
        <Link to="/more/name" className="card list-row nodeco inherit contest-card">
          <span className="f1 min0">
            <span className="tiny blue bold block">앱 이름 공모전 진행 중</span>
            <span className="semi block">우리 앱의 이름을 지어 주세요</span>
            <span className="tiny muted block">한 사람당 후보 2개까지 낼 수 있어요</span>
          </span>
          <Icon name="next" size={18} />
        </Link>
      )}
      {staff && todo.data && <TeacherCard todo={todo.data} classId={u.classId ?? undefined} />}

      <section className="card stack g14">
        <div className="row between">
          <h2 className="label m0">오늘의 맥체인</h2>
          <span className="tiny muted">{now.getMonth() + 1}월 {now.getDate()}일 ({WEEKDAYS[now.getDay()]})</span>
        </div>
        {next === -1 ? (
          <div className="stack g4">
            <span className="mid">오늘 4장을 모두 읽었어요</span>
            <span className="small muted">내일 말씀도 여기서 기다릴게요.</span>
          </div>
        ) : doneToday === 0 ? (
          <div className="stack g4">
            <span className="mid">{chapters[next].ref}부터 시작해요</span>
            <span className="small muted">하루 1장만 읽어도 분반 점수와 연속 읽기에 들어가요.</span>
          </div>
        ) : (
          <div className="stack g4">
            <div className="row items-baseline g6"><span className="big num">{doneToday}</span><span className="unit">/ 4장</span></div>
            <span className="small muted">다음 · <b className="ink semi">{chapters[next].ref}</b></span>
          </div>
        )}
        <ul className="chapter-chips" aria-label="오늘 읽을 장">
          {chapters.map((c, i) => {
            const done = doneIdx.includes(i);
            return (
              <li key={c.ref}>
                <Link to={`/read/${i}`} className={`chapter-chip ${done ? 'on' : ''}`} aria-label={`${c.ref}${done ? ', 읽음' : ''}`}>
                  {done && <Icon name="check" size={14} />}<span className="ellipsis">{c.ref}</span>
                </Link>
              </li>
            );
          })}
        </ul>
        <Link className="btn full" to={next === -1 ? '/bible' : `/read/${next}`}>
          {next === -1 ? '오늘 읽은 말씀 보기' : doneToday === 0 ? '읽기 시작' : '이어서 읽기'}
        </Link>
      </section>

      <div className="grid2">
        <Link to="/more/badges" className="card tight stack g6 nodeco inherit">
          <span className="small muted">연속 읽기</span>
          <span className="mid num nowrap">{streak}일</span>
          <span className="tiny blue bold">{!nextBadge ? '연속 배지 모두 받음' : streak === 0 ? '오늘 읽으면 1일째 ›' : `배지까지 ${nextBadge - streak}일 남았어요 ›`}</span>
        </Link>
        <Link to="/study" className="card tight stack g6 nodeco inherit">
          <span className="small muted">오늘 공부</span>
          {s.study.runningSince
            ? <LiveStudy base={s.study.todaySec} since={s.study.runningSince} />
            : <><span className="mid num nowrap">{hm(studySec)}</span><span className="tiny muted">타이머 열기 ›</span></>}
        </Link>
      </div>

      {u.classId && (
        <section className="card stack">
          <div className="row between">
            <h2 className="h3">{className(u.classId)} 오늘</h2>
            {classNow.data && <span className="small muted num">{classNow.data.done} / {classNow.data.members}명 읽음</span>}
          </div>
          {!classNow.data && classNow.error && <div className="small danger">반 현황을 불러오지 못했어요. <button className="linkbtn" onClick={classNow.reload}>다시 시도</button></div>}
          {!classNow.data && !classNow.error && <div className="small muted">반 현황을 불러오는 중…</div>}
          {classNow.data && (
            <>
              <div className="bar" aria-hidden="true"><i style={{ width: `${classNow.data.members ? (classNow.data.done / classNow.data.members) * 100 : 0}%` }} /></div>
              <button className={armed ? 'btn' : 'btn soft'} disabled={sent || left <= 0} onClick={nudge}>
                {sent ? '오늘 알림을 보냈어요' : left <= 0 ? '모두 읽었어요' : armed ? `${left}명에게 보낼까요? 한 번 더 누르세요` : `아직 안 읽은 ${left}명에게 알리기`}
              </button>
              <span className="tiny muted">누가 보냈는지는 표시되지 않아요. 하루에 한 번 보낼 수 있어요.</span>
            </>
          )}
        </section>
      )}

      <section className="card stack g8">
        <div className="row between mb4">
          <h2 className="h3">{now.getMonth() + 1}월 분반 레이스</h2>
          <span className="tiny muted">{daysLeft === 0 ? '오늘 마감' : `마감 D-${daysLeft}`}</span>
        </div>
        <div className="seg mb6" role="group" aria-label="부문">
          <button aria-pressed={kind === 'word'} onClick={() => setKind('word')}>말씀 랭킹</button>
          <button aria-pressed={kind === 'study'} onClick={() => setKind('study')}>공부 랭킹</button>
        </div>
        {scoresErr && ranked.length === 0 && <div className="small py8 danger">순위를 불러오지 못했어요. <button className="linkbtn" onClick={reloadScores}>다시 시도</button></div>}
        {scoresLoading && ranked.length === 0 && !scoresErr && <div className="small muted py8">순위를 불러오는 중…</div>}
        {!scoresErr && !scoresLoading && ranked.length === 0 && <div className="small muted py8">이번 달 기록이 아직 없어요. 맥체인을 읽으면 순위가 생겨요.</div>}
        {!scoresErr && !scoresLoading && allZero && <div className="small muted py8">{kind === 'word' ? '한 달에 4일 이상 읽은 친구가 생기면 순위가 시작돼요.' : '한 달에 4일 이상(하루 10분 이상) 공부한 친구가 생기면 순위가 시작돼요.'}</div>}
        {!allZero && ranked.map((r, i) => (
          <div key={r.id} className={`rank-row ${r.id === u.classId ? 'mine' : ''}`}>
            <span className={`rank-no ${i === 0 ? 'first' : ''}`}>{i + 1}</span>
            <span className="f1">{r.name ?? className(r.id)}{r.id === u.classId ? ' · 우리' : ''}</span>
            <span className="num semi">{fmt1(r.score)}점</span>
          </div>
        ))}
        {!allZero && (oneMore !== null || gapToFirst > 0) && (
          <div className="small card-foot stack g4">
            {oneMore !== null && <span>한 명만 더 참여하면 <b className="blue">{fmt1(oneMore)}점</b>으로 올라가요</span>}
            {gapToFirst > 0 && <span className="muted">1위까지 <b className="ink num">{fmt1(gapToFirst)}점</b></span>}
          </div>
        )}
        <button className="linkbtn how-btn" aria-expanded={howOpen} onClick={() => setHowOpen(!howOpen)}>
          점수는 어떻게 정해져요? <span className={`how-caret ${howOpen ? 'up' : ''}`}><Icon name="next" size={14} /></span>
        </button>
        {howOpen && (
          <div className="tiny muted stack g4">
            {kind === 'word' ? (
              <>
                <span>점수 = (1인 평균 읽은 장 + 카톡 공유 + 출석 보너스) × 참여 비율</span>
                <span>하루 1장부터 들어가요. 카톡 공유는 하루 1번까지, 토요교제·주일에 1번 출석할 때마다 2점이 더해져요.</span>
                <span>참여 비율은 한 달에 4일 이상 읽은 친구가 반에서 몇 명인지예요.</span>
              </>
            ) : (
              <>
                <span>점수 = (1인 평균 공부 시간 + 목표 보너스) × 참여 비율</span>
                <span>하루 목표를 채운 날마다 0.5시간이 더해져요. 참여 비율은 한 달에 4일 이상(하루 10분 이상) 공부한 친구가 반에서 몇 명인지예요.</span>
              </>
            )}
          </div>
        )}
      </section>

      {awards.length > 0 && (
        <section className="fade-in card stack g6">
          <h2 className="h3">{Number(awards[0].month.slice(5, 7))}월 시상</h2>
          {awards.map((a) => <div key={a.category} className="row between small"><span>{a.category === 'word' ? '말씀 랭킹 1위' : '공부 랭킹 1위'}</span><b>{className(a.classId)}{a.classId === u.classId ? ' · 우리 반' : ''}</b></div>)}
        </section>
      )}

      <section className="card list">
        <Link to="/board" className="list-row">
          <span className="f1 min0"><span className="tiny muted">공지</span><br />
            {notices[0]?.title || !data.live()
              ? <span className="name">{notices[0]?.title ?? '12월 겨울 수련회 신청 안내'}</span>
              : noticesLoading ? <span className="small muted">공지를 불러오는 중…</span>
              : noticesErr ? <span className="small muted">공지를 불러오지 못했어요</span>
              : <span className="small muted">새 공지가 없어요</span>}
          </span>
          {noticesErr && !noticesLoading
            ? <button type="button" className="linkbtn small" onClick={(e) => { e.preventDefault(); reloadNotices(); }}>다시 시도</button>
            : <Icon name="next" size={18} />}
        </Link>
        {birthdays.length > 0 && (
          <Link to="/board?tab=prayer" className="list-row fade-in">
            <span className="f1"><span className="tiny muted">오늘 생일</span><br />{birthdays.map((b, k) => <span key={b.userid}>{k > 0 && ', '}<span className="name">{b.name}</span> <span className="name-sub">· {className(b.classId)}</span></span>)}</span>
            <Icon name="next" size={18} />
          </Link>
        )}
        {exams.length > 0 && (
          <Link to="/more/calendar" className="list-row fade-in">
            <span className="f1"><span className="tiny muted">이번 주 시험</span><br /><span className="small">{exams.map((x) => `${className(x.classId)} ${x.n}명`).join(' · ')}</span></span>
            <Icon name="next" size={18} />
          </Link>
        )}
      </section>

      <InstallCard />
    </main>
  );
}

/** 선생님·관리자만: 지금 확인할 일. 0인 줄은 빼고, 아무것도 없으면 한 줄로. */
function TeacherCard({ todo, classId }: { todo: data.TeacherTodo; classId?: string }) {
  const mine = classId ? todo.inactive.filter((p) => p.classId === classId).length : 0;
  const rows: Array<[string, string, string]> = [];
  if (todo.signups) rows.push(['가입 승인 대기', `${todo.signups}명`, '/more/admin#approve']);
  if (todo.gyoje) rows.push(['교제록 승인 대기', `${todo.gyoje}건`, '/more/admin#gyoje']);
  if (todo.anon) rows.push(['답장 기다리는 익명 기도', `${todo.anon}개`, '/board?tab=prayer']);
  if (todo.inactive.length) rows.push(['이번 주 아직 안 읽은 학생', classId ? `우리 반 ${mine}명 · 전체 ${todo.inactive.length}명` : `${todo.inactive.length}명`, '/more/admin#inactive']);
  return (
    <section className="card list teacher-card">
      <h2 className="h3 teacher-head">선생님 할 일</h2>
      {rows.length === 0 && <div className="small muted teacher-empty">지금 확인할 일이 없어요.</div>}
      {rows.map(([label, n, to]) => (
        <Link key={label} to={to} className="list-row">
          <span className="f1 min0 small">{label}</span>
          <b className="num small">{n}</b>
          <Icon name="next" size={18} />
        </Link>
      ))}
    </section>
  );
}

/** 공부 중일 때 홈에서도 초 단위로 흐르는 시간. "25:13", 한 시간이 넘으면 "1:05:32". */
function LiveStudy({ base, since }: { base: number; since: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const sec = Math.max(0, Math.floor(base + (now - since) / 1000));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const ss = String(sec % 60).padStart(2, '0');
  const clock = h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
  return (
    <>
      <span className="mid num nowrap" role="timer" aria-label={`오늘 공부 ${hm(sec)}`}>{clock}</span>
      <span className="tiny blue bold row g6"><span className="live-dot" aria-hidden="true" />공부 중 ›</span>
    </>
  );
}
