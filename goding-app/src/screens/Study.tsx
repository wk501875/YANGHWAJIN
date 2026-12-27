import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as data from '../api/data';
import { useRemote } from '../lib/useRemote';
import { personOf, STUDY_BLOCK_SEC, STUDY_BREAK_SEC, useApp, useDerived } from '../store/AppStore';
import { dateKey } from '../lib/mccheyne';
const todayKey = () => dateKey(new Date());
import { readingFor } from '../lib/mccheyne';
import { fmt1, GOAL_BONUS_HOURS, GOAL_CHOICES_SEC, rank, STUDY_DAY_MIN_SEC, studyRows, studyScore } from '../lib/scoring';
import { Icon } from '../components/Icon';
import { className, ConfirmButton, NameTag, Sheet } from '../components/ui';

const hms = (sec: number) => {
  const t = Math.floor(sec);
  return `${String(Math.floor(t / 3600)).padStart(2, '0')}:${String(Math.floor((t % 3600) / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

const goalText = (sec: number) => { const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60); return `${h ? `${h}시간` : ''}${m ? ` ${m}분` : ''}`.trim(); };

const noWeek: typeof data.weeklyStudy = async () => [];

export function Study() {
  const { s, startStudy, pauseStudy, completeBlock, takeBreakBible, addExam, removeExam, setStudyGoal, setFocus, toast } = useApp();
  const { studySec } = useDerived();
  const nav = useNavigate();
  const [, tick] = useState(0);
  // 개인 순위는 선생님·관리자만 봐요. 학생에게는 분반 순위만 보여요 (DB도 학생에게 다른 학생 기록을 열지 않아요).
  const staff = s.user!.role === 'teacher' || s.user!.role === 'admin';
  const [pickedTab, setTab] = useState<'person' | 'class'>('person');
  const tab = staff ? pickedTab : 'class';
  const [breakOpen, setBreakOpen] = useState(false);
  const [ex1, setEx1] = useState('');
  const [moreGoals, setMoreGoals] = useState(false);
  const [examOpen, setExamOpen] = useState(false);
  const [ex2, setEx2] = useState('');
  const running = !!s.study.runningSince;
  const blockSec = s.study.blockStart + (running ? (Date.now() - s.study.runningSince!) / 1000 : 0);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, [running]);

  // The hour is full: credit it, stop, and ask for the Bible break (also handled on other screens in App).
  useEffect(() => {
    if (running && blockSec >= STUDY_BLOCK_SEC) completeBlock();
  }, [running, blockSec, completeBlock]);
  // Open the break sheet whenever a break becomes due; closing it leaves the due card below to reopen it.
  useEffect(() => { if (s.study.breakDue) setBreakOpen(true); }, [s.study.breakDue]);

  const me = personOf(s.user!);
  const { data: live } = useRemote(data.studyingNow, [], [running]);
  const { data: week } = useRemote(staff ? data.weeklyStudy : noWeek, [], [running, staff]);
  const { data: scores } = useRemote(data.classScores, []);
  const { data: month } = useRemote(data.myStudyMonth, { days: 0, goalDays: 0, bonusHours: 0 }, [Math.floor(studySec / 600)]);
  const goal = s.study.goalSec;
  const reached = !!goal && studySec >= goal;
  const pickGoal = (sec: number) => {
    if (studySec > 0 && goal && sec < goal) { toast('공부를 시작한 뒤에는 목표를 낮출 수 없어요'); return; }
    setStudyGoal(sec);
  };
  const others = live.filter((x) => x.who.userid !== me.userid);
  const verse = readingFor(new Date())[3];
  const verseRead = (s.readDone[todayKey()] ?? []).includes(3);
  const hm = (sec: number) => { const m = Math.floor(sec / 60); return m >= 60 ? `${Math.floor(m / 60)}시간 ${m % 60}분` : `${m}분`; };
  /** 쉬는 시간 성경: 오늘 맥체인 4번째 장을 열고, 그 장을 "다 읽었어요" 하면 쉬는 시간이 끝나요. 이미 읽었으면 바로 끝나요. */
  const openBible = () => {
    if (running) pauseStudy();
    setBreakOpen(false);
    if (verseRead) { takeBreakBible(); toast('오늘 그 장은 이미 읽었어요 · 공부를 이어 할 수 있어요'); return; }
    nav('/read/3', { state: { breakRead: true } });
  };
  const canResume = s.study.resumePending || s.study.todaySec > 0;

  return (
    <main className="page">
      <div className="topbar"><h1 className="title m0">공부</h1></div>

      <section className={`card stack g14 timer-card ${running ? 'running' : ''}`}>
        <span className="label row g6">{running ? <><span className="live-dot" aria-hidden="true" />공부 중</> : '오늘 공부한 시간'}</span>
        <span className="sr-only" aria-live="polite">{running ? '타이머가 돌아가고 있어요' : s.study.breakDue ? '3시간을 이어서 공부했어요. 쉬는 시간이에요' : '타이머가 멈췄어요'}</span>
        {s.study.breakDue && <button className="btn soft" onClick={() => setBreakOpen(true)}>3시간 이어서 공부했어요 · 쉬는 시간 열기</button>}
        {!s.study.breakDue && blockSec >= STUDY_BREAK_SEC && <button className="btn soft" onClick={() => setBreakOpen(true)}>1시간 넘게 공부했어요 · 쉬는 시간에 성경 읽기</button>}
        <span className="num timer-num">{hms(studySec)}</span>
        <div className="stack g6">
          <div className="bar" role="progressbar" aria-label="이어서 공부한 시간" aria-valuemin={0} aria-valuemax={STUDY_BLOCK_SEC / 60} aria-valuenow={Math.floor(Math.min(blockSec, STUDY_BLOCK_SEC) / 60)}><i style={{ width: `${(Math.min(blockSec, STUDY_BLOCK_SEC) / STUDY_BLOCK_SEC) * 100}%` }} /></div>
          <div className="row between tiny muted g8">
            <span>{s.study.breakDue ? '성경을 읽으면 다시 시작할 수 있어요' : `이어서 ${hm(blockSec)} · 3시간이 되면 쉬어요`}</span>
            <span className="nowrap">{s.study.focus ? '집중 모드' : ''}</span>
          </div>
        </div>
        <div className="row g8">
          <button className="btn f1 nowrap" disabled={!!s.study.breakDue} onClick={() => (running ? pauseStudy() : startStudy())}>
            <Icon name={running ? 'pause' : 'play'} /> {running ? '잠깐 멈추기' : canResume ? '이어 하기' : '공부 시작'}
          </button>
          <button className="btn grey nowrap" onClick={() => setBreakOpen(true)}>쉬는 시간</button>
        </div>
        <button className="list-row row-btn divided-top" role="switch" aria-checked={!!s.study.focus} onClick={() => setFocus(!s.study.focus)}>
          <span className="f1 min0">
            <span className="bold">집중 모드</span>
            <span className="tiny muted block">화면이 켜진 채로 있고, 다른 앱으로 가면 멈춰요.{!s.study.focus && ' 꺼 두면 화면이 꺼져도 3시간까지 세요.'}</span>
          </span>
          <span className={`switch ${s.study.focus ? 'on' : ''}`} aria-hidden="true" />
        </button>
      </section>

      <section className="card stack g12">
        <div className="row between">
          <span className="label">오늘 목표</span>
          {goal && <span className={`tag ${reached ? 'blue' : ''}`}>{reached ? `달성 · 보너스 +${GOAL_BONUS_HOURS}시간` : `${goalText(goal)} 목표`}</span>}
        </div>
        {goal && (
          <div className="stack g6">
            <div className="bar"><i style={{ width: `${Math.min(1, studySec / goal) * 100}%` }} /></div>
            <div className="row between tiny muted">
              <span>{reached ? '오늘 목표를 채웠어요' : `${goalText(Math.max(60, Math.ceil((goal - studySec) / 60) * 60))} 남았어요`}</span>
              <span className="num">{Math.floor(studySec / 60)}분 / {Math.round(goal / 60)}분</span>
            </div>
          </div>
        )}
        <div className="chips wrap" role="group" aria-label="공부 목표 시간">
          {GOAL_CHOICES_SEC.filter((sec, k) => moreGoals || k < 4 || goal === sec).map((sec) => (
            <button key={sec} className="chip" aria-pressed={goal === sec} onClick={() => pickGoal(sec)}>{goalText(sec)}</button>
          ))}
          {!moreGoals && GOAL_CHOICES_SEC.length > 4 && <button className="chip" onClick={() => setMoreGoals(true)}>더 보기</button>}
        </div>
        <span className="tiny muted">
          목표를 채운 날은 분반 점수에 보너스 {GOAL_BONUS_HOURS}시간이 더해져요. 공부를 시작한 뒤에는 목표를 높일 수만 있어요.
          {month.days > 0 && <> 이번 달 {month.days}일 공부 · 목표 달성 {month.goalDays}일 (보너스 {month.bonusHours}시간)</>}
        </span>
      </section>

      <section className="card stack">
        <button className="list-row row-btn" aria-expanded={examOpen} onClick={() => setExamOpen(!examOpen)}>
          <span className="f1 min0">
            <span className="bold block">시험 기간 등록</span>
            <span className="tiny muted block">{s.exams.length ? `${s.exams.length}개 등록됨 · ` : ''}등록한 날은 성경을 못 읽어도 연속 기록이 끊기지 않아요</span>
          </span>
          <span className={`how-caret ${examOpen ? 'up' : ''}`}><Icon name="next" size={18} /></span>
        </button>
        {examOpen && <>
        <div className="grid2">
          <div className="field"><label htmlFor="ex1">시작</label><input id="ex1" type="date" className="input" value={ex1} onChange={(e) => setEx1(e.target.value)} /></div>
          <div className="field"><label htmlFor="ex2">끝</label><input id="ex2" type="date" className="input" min={ex1 || undefined} value={ex2} onChange={(e) => setEx2(e.target.value)} /></div>
        </div>
        {ex1 && ex2 && ex2 < ex1 && <span className="tiny danger">끝 날짜가 시작 날짜보다 빨라요.</span>}
        <button className="btn soft" disabled={!ex1 || !ex2 || ex2 < ex1} onClick={() => { addExam(ex1, ex2); setEx1(''); setEx2(''); toast('시험 기간을 등록했어요. 그동안 연속 기록이 끊기지 않아요'); }}>시험 기간 등록</button>
        {s.exams.map((e) => (
          <div key={e.start + e.end} className="row between small">
            <span><span className="tag blue">등록됨</span> {e.start.slice(5).replace('-', '/')} ~ {e.end.slice(5).replace('-', '/')}</span>
            <ConfirmButton label="삭제" confirmLabel="정말 삭제" onConfirm={() => { removeExam(e.start, e.end); toast('시험 기간을 지웠어요'); }} />
          </div>
        ))}
        <span className="tiny muted">등록하면 홈의 "이번 주 시험"에 분반별 인원으로 보여요.</span>
        </>}
      </section>

      <section className="card">
        <div className="card-head"><h3><span className="dot good" />지금 공부 중 {others.length + (running ? 1 : 0)}명</h3></div>
        {running && <div className="list-row"><NameTag p={me} size={34} /><span className="num muted small ml-auto">{hm(studySec)}</span></div>}
        {others.map(({ who, minutes }) => (
          <div key={who.userid} className="list-row"><NameTag p={who} size={34} /><span className="num muted small ml-auto">{hm(minutes * 60)}</span></div>
        ))}
      </section>

      <div className="section-title">{staff ? '이번 주 순위' : '분반 순위'}</div>
      <section className="card stack">
        {staff && (
          <div className="seg" role="group" aria-label="순위 종류">
            <button aria-pressed={tab === 'person'} onClick={() => setTab('person')}>개인 (선생님만)</button>
            <button aria-pressed={tab === 'class'} onClick={() => setTab('class')}>분반</button>
          </div>
        )}
        <div>
          {tab === 'person'
            ? week.map(({ who, hours }, i) => (
              <div key={who.userid} className="list-row">
                <span className={`num rank-no ${i === 0 ? 'first' : ''}`}>{i + 1}</span>
                <NameTag p={who} size={32} /><span className="num ml-auto">{hours}시간</span>
              </div>))
            : rank(studyRows(scores), studyScore, (x) => x.participatingStudy).map((c, i) => (
              <div key={c.classId} className={`list-row ${c.classId === s.user!.classId ? 'bold' : ''}`}>
                <span className={`num rank-no ${i === 0 ? 'first' : ''}`}>{i + 1}</span>
                <span className="f1">{c.name ?? className(c.classId)}</span>
                <span className="small muted num">평균 {c.avgStudyHours}시간{c.avgBonusHours > 0 ? ` + 보너스 ${c.avgBonusHours}` : ''} · {c.members}명 중 {c.participatingStudy}명</span>
                <span className="num w54 right">{fmt1(studyScore(c))}</span>
              </div>))}
        </div>
      </section>

      <span className="tiny muted px4">분반 점수 = (1인 평균 공부 시간 + 목표 보너스) × 참여 비율 · 하루 {STUDY_DAY_MIN_SEC / 60}분 이상 공부한 날이 한 달에 4일 이상이면 참여예요.</span>


      <Sheet open={breakOpen} onClose={() => setBreakOpen(false)} label="쉬는 시간">
        <h2 className="title">쉬는 시간이에요</h2>
        <div className="callout lg">
          {verseRead ? '오늘 맥체인은 이미 읽었어요. 잠깐 눈을 쉬어 가요.' : `오늘 맥체인 ${verse.ref}을 펼쳐 볼까요?`}
        </div>
        <button className="btn full" onClick={openBible}>
          <Icon name="book" /> {verseRead ? '이미 읽었어요 · 쉬는 시간 끝내기' : `${verse.ref} 읽기`}
        </button>
        {!s.study.breakDue && <button className="btn grey full" onClick={() => setBreakOpen(false)}>계속 공부하기</button>}
        <p className="tiny muted m0">{verseRead ? '' : '"다 읽었어요"를 누르면 쉬는 시간이 끝나요. 공부 탭으로 돌아와 "이어 하기"를 눌러요.'}</p>
      </Sheet>
    </main>
  );
}
