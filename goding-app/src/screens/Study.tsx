import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as data from '../api/data';
import { useRemote } from '../lib/useRemote';
import { personOf, STUDY_BLOCK_SEC, STUDY_BREAK_SEC, useApp, useDerived } from '../store/AppStore';
import { readingFor } from '../lib/mccheyne';
import { fmt1, GOAL_BONUS_HOURS, GOAL_CHOICES_SEC, rank, STUDY_DAY_MIN_SEC, studyScore } from '../lib/scoring';
import { Icon } from '../components/Icon';
import { className, ConfirmButton, NameTag, Sheet } from '../components/ui';

const hms = (sec: number) => {
  const t = Math.floor(sec);
  return `${String(Math.floor(t / 3600)).padStart(2, '0')}:${String(Math.floor((t % 3600) / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

const goalText = (sec: number) => { const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60); return `${h ? `${h}시간` : ''}${m ? ` ${m}분` : ''}`.trim(); };

export function Study() {
  const { s, startStudy, pauseStudy, completeBlock, takeBreakBible, addExam, removeExam, setStudyGoal, toast } = useApp();
  const { studySec } = useDerived();
  const nav = useNavigate();
  const [, tick] = useState(0);
  const [tab, setTab] = useState<'person' | 'class'>('person');
  const [breakOpen, setBreakOpen] = useState(false);
  const [ex1, setEx1] = useState('');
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
  const { data: week } = useRemote(data.weeklyStudy, [], [running]);
  const { data: scores } = useRemote(data.classScores, []);
  const { data: month } = useRemote(data.myStudyMonth, { days: 0, goalDays: 0, bonusHours: 0 }, [Math.floor(studySec / 600)]);
  const goal = s.study.goalSec;
  const reached = !!goal && studySec >= goal;
  const pickGoal = (sec: number) => {
    if (s.study.todaySec > 0 && goal && sec < goal) { toast('공부를 시작한 뒤에는 목표를 낮출 수 없어요'); return; }
    setStudyGoal(sec);
  };
  const others = live.filter((x) => x.who.userid !== me.userid);
  const verse = readingFor(new Date())[3];

  return (
    <main className="page">
      <div className="topbar"><span className="title">공부</span><span className="small muted">1시간마다 쉬는 시간 권장</span></div>

      <section className="card stack" style={{ gap: 14 }}>
        <span className="label">{running ? '공부 중' : '오늘 공부한 시간'}</span>
        {s.study.breakDue && <button className="btn soft" onClick={() => setBreakOpen(true)}>3시간 연속 공부 완료 · 쉬는 시간 열기</button>}
        {!s.study.breakDue && blockSec >= STUDY_BREAK_SEC && <button className="btn soft" onClick={() => { pauseStudy(); setBreakOpen(true); }}>1시간 넘게 공부했어요 · 쉬는 시간에 성경 읽기</button>}
        {s.study.resumePending && !s.study.breakDue && <button className="btn soft" onClick={() => startStudy()}>쉬는 시간 끝 · 공부 이어 하기</button>}
        <span className="num" style={{ fontSize: 48, fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1 }}>{hms(studySec)}</span>
        <div className="stack" style={{ gap: 6 }}>
          <div className="bar"><i style={{ width: `${(Math.min(blockSec, STUDY_BLOCK_SEC) / STUDY_BLOCK_SEC) * 100}%` }} /></div>
          <div className="row between tiny muted"><span>이어서 {Math.floor(blockSec / 60)}분</span><span>{s.study.breakDue ? '성경을 읽고 이어서 시작해요' : '화면이 꺼져도 3시간까지는 세요'}</span></div>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button className="btn" style={{ flex: 1 }} disabled={!!s.study.breakDue} onClick={() => (running ? pauseStudy() : startStudy())}>
            <Icon name={running ? 'pause' : 'play'} /> {running ? '잠깐 멈추기' : '공부 시작'}
          </button>
          <button className="btn grey" onClick={() => { pauseStudy(); setBreakOpen(true); }}>쉬는 시간 보기</button>
        </div>
      </section>

      <section className="card stack" style={{ gap: 12 }}>
        <div className="row between">
          <span className="label">오늘 목표</span>
          {goal && <span className={`tag ${reached ? 'blue' : ''}`}>{reached ? `달성 · 보너스 +${GOAL_BONUS_HOURS}시간` : `${goalText(goal)} 목표`}</span>}
        </div>
        {goal && (
          <div className="stack" style={{ gap: 6 }}>
            <div className="bar"><i style={{ width: `${Math.min(1, studySec / goal) * 100}%` }} /></div>
            <div className="row between tiny muted">
              <span>{reached ? '오늘 목표를 채웠어요' : `${goalText(Math.max(60, Math.ceil((goal - studySec) / 60) * 60))} 남았어요`}</span>
              <span className="num">{Math.floor(studySec / 60)}분 / {Math.round(goal / 60)}분</span>
            </div>
          </div>
        )}
        <div className="chips" role="group" aria-label="공부 목표 시간" style={{ flexWrap: 'wrap' }}>
          {GOAL_CHOICES_SEC.map((sec) => (
            <button key={sec} className="chip" aria-pressed={goal === sec} onClick={() => pickGoal(sec)}>{goalText(sec)}</button>
          ))}
        </div>
        <span className="tiny muted">
          목표를 채운 날은 분반 점수에 보너스 {GOAL_BONUS_HOURS}시간이 더해져요. 공부를 시작한 뒤에는 목표를 높일 수만 있어요.
          {month.days > 0 && <> 이번 달 {month.days}일 공부 · 목표 달성 {month.goalDays}일 (보너스 {month.bonusHours}시간)</>}
        </span>
      </section>

      <section className="card">
        <div className="card-head"><h3><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 4, background: 'var(--good)', marginRight: 8 }} />지금 공부 중 {others.length + (running ? 1 : 0)}명</h3></div>
        {running && <div className="list-row"><NameTag p={me} size={34} /><span className="num muted small" style={{ marginLeft: 'auto' }}>{Math.floor(studySec / 60)}분</span></div>}
        {others.map(({ who, minutes }) => (
          <div key={who.userid} className="list-row"><NameTag p={who} size={34} /><span className="num muted small" style={{ marginLeft: 'auto' }}>{Math.floor(minutes / 60)}:{String(minutes % 60).padStart(2, '0')}</span></div>
        ))}
      </section>

      <div className="section-title">이번 주 순위</div>
      <section className="card stack">
        <div className="seg" role="group" aria-label="순위 종류">
          <button aria-pressed={tab === 'person'} onClick={() => setTab('person')}>개인</button>
          <button aria-pressed={tab === 'class'} onClick={() => setTab('class')}>분반</button>
        </div>
        <div>
          {tab === 'person'
            ? week.map(({ who, hours }, i) => (
              <div key={who.userid} className="list-row">
                <span className="num" style={{ width: 18, fontWeight: 800, color: i === 0 ? 'var(--accent)' : 'var(--muted)' }}>{i + 1}</span>
                <NameTag p={who} size={32} /><span className="num" style={{ marginLeft: 'auto' }}>{hours}시간</span>
              </div>))
            : rank(scores, studyScore, (x) => x.participatingStudy).map((c, i) => (
              <div key={c.classId} className="list-row" style={{ fontWeight: c.classId === s.user!.classId ? 700 : 400 }}>
                <span className="num" style={{ width: 18, fontWeight: 800, color: i === 0 ? 'var(--accent)' : 'var(--muted)' }}>{i + 1}</span>
                <span style={{ flex: 1 }}>{className(c.classId)}</span>
                <span className="small muted num">평균 {c.avgStudyHours}h{c.avgBonusHours > 0 ? ` +${c.avgBonusHours}` : ''} · 참여 {c.participatingStudy}/{c.members}</span>
                <span className="num" style={{ width: 54, textAlign: 'right' }}>{fmt1(studyScore(c))}</span>
              </div>))}
        </div>
      </section>

      <span className="tiny muted" style={{ padding: '0 4px' }}>분반 점수 = (1인 평균 공부 시간 + 목표 보너스) × 참여 비율 · 하루 {STUDY_DAY_MIN_SEC / 60}분 이상 공부한 날이 한 달에 4일 이상이면 참여예요.</span>

      <div className="section-title">시험 기간</div>
      <section className="card stack">
        <div className="grid2">
          <div className="field"><label htmlFor="ex1">시작</label><input id="ex1" type="date" className="input" value={ex1} onChange={(e) => setEx1(e.target.value)} /></div>
          <div className="field"><label htmlFor="ex2">끝</label><input id="ex2" type="date" className="input" value={ex2} onChange={(e) => setEx2(e.target.value)} /></div>
        </div>
        <button className="btn soft" disabled={!ex1 || !ex2 || ex2 < ex1} onClick={() => { addExam(ex1, ex2); setEx1(''); setEx2(''); toast('시험 기간을 등록했어요. 그동안 연속 기록이 끊기지 않아요'); }}>시험 기간 등록</button>
        {s.exams.map((e) => (
          <div key={e.start + e.end} className="row between small">
            <span><span className="tag blue">등록됨</span> {e.start.slice(5).replace('-', '/')} ~ {e.end.slice(5).replace('-', '/')}</span>
            <ConfirmButton label="삭제" confirmLabel="정말 삭제" onConfirm={() => { removeExam(e.start, e.end); toast('시험 기간을 지웠어요'); }} />
          </div>
        ))}
        <span className="tiny muted">등록하면 피드에 "이번 주 시험 보는 친구들"로 올라가요.</span>
      </section>

      <Sheet open={breakOpen} onClose={() => setBreakOpen(false)} label="쉬는 시간">
        <h2 className="title">쉬는 시간이에요</h2>
        <div style={{ background: 'var(--sunk)', borderRadius: 16, padding: 18, fontSize: 16 }}>
          오늘 맥체인 {verse.ref}을 펼쳐 볼까요?
        </div>
        <button className="btn full" onClick={() => { takeBreakBible(); setBreakOpen(false); nav('/bible'); }}>
          <Icon name="book" /> 성경 열기
        </button>
        <p className="tiny muted" style={{ margin: 0 }}>성경을 읽고 나면 화면 아래 "공부 이어 하기"를 눌러 이어서 시작하세요.</p>
      </Sheet>
    </main>
  );
}
