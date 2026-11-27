import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SCORES, STUDYING_NOW, WEEK_STUDY } from '../api/mock';
import { personOf, STUDY_BLOCK_SEC, useApp, useDerived } from '../store/AppStore';
import { readingFor } from '../lib/mccheyne';
import { fmt1, rank, studyScore } from '../lib/scoring';
import { Icon } from '../components/Icon';
import { className, NameTag, PageHead, Sheet } from '../components/ui';

const hms = (sec: number) => {
  const t = Math.floor(sec);
  return `${String(Math.floor(t / 3600)).padStart(2, '0')}:${String(Math.floor((t % 3600) / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

export function Study() {
  const { s, startStudy, pauseStudy, takeBreakBible, addExam, toast } = useApp();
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

  // Every full hour: pause and ask for the Bible button before the next block.
  useEffect(() => {
    if (running && blockSec >= STUDY_BLOCK_SEC && !breakOpen) {
      pauseStudy();
      setBreakOpen(true);
    }
  }, [running, blockSec, breakOpen, pauseStudy]);

  const me = personOf(s.user!);
  const verse = readingFor(new Date())[3];
  const bars = 36;
  const filled = Math.round((Math.min(blockSec, STUDY_BLOCK_SEC) / STUDY_BLOCK_SEC) * bars);

  return (
    <main className="page">
      <PageHead eyebrow="함께 공부해요" title="공부 타이머" />

      <section className="card stack" style={{ alignItems: 'center', padding: '24px 18px', background: 'var(--sky)' }}>
        <div className="display num" style={{ fontFamily: 'var(--sans)', fontWeight: 800, fontSize: 52, letterSpacing: '-0.02em' }}>{hms(studySec)}</div>
        <div className="small muted">{running ? '공부 중' : '오늘 공부한 시간'}</div>
        <button
          onClick={() => (running ? pauseStudy() : startStudy())}
          aria-label={running ? '잠깐 멈추기' : '공부 시작'}
          style={{ width: 76, height: 76, borderRadius: '50%', border: 0, background: 'var(--accent)', color: '#fff', display: 'grid', placeItems: 'center', boxShadow: '0 10px 24px rgb(47 107 255 / .35)', margin: '6px 0' }}
        >
          <Icon name={running ? 'pause' : 'play'} size={30} stroke={2.4} />
        </button>
        <div style={{ display: 'flex', alignItems: 'center', gap: 3, height: 40, width: '100%' }} aria-hidden="true">
          {Array.from({ length: bars }, (_, i) => (
            <i key={i} style={{ flex: 1, borderRadius: 2, height: `${30 + ((i * 37) % 70)}%`, background: i < filled ? 'var(--accent)' : 'rgb(20 20 20 / .12)' }} />
          ))}
        </div>
        <div className="row between tiny muted" style={{ width: '100%' }}>
          <span>이번 1시간 {Math.floor(blockSec / 60)}분</span><span>60분마다 쉬는 시간</span>
        </div>
        <button className="btn soft sm" onClick={() => { pauseStudy(); setBreakOpen(true); }}>쉬는 시간 미리보기</button>
      </section>

      <section className="card">
        <div className="card-head"><h3><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 4, background: 'var(--mint)', marginRight: 8 }} />지금 공부 중 {STUDYING_NOW.length + (running ? 1 : 0)}명</h3></div>
        {running && <div className="list-row"><NameTag p={me} size={34} /><span className="num muted small" style={{ marginLeft: 'auto' }}>{Math.floor(studySec / 60)}분</span></div>}
        {STUDYING_NOW.map(({ who, minutes }) => (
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
            ? WEEK_STUDY.map(({ who, hours }, i) => (
              <div key={who.userid} className="list-row">
                <span className="num" style={{ width: 18, fontWeight: 800, color: i === 0 ? 'var(--gold)' : 'var(--muted)' }}>{i + 1}</span>
                <NameTag p={who} size={32} /><span className="num" style={{ marginLeft: 'auto' }}>{hours}시간</span>
              </div>))
            : rank(SCORES, studyScore, (x) => x.participatingStudy).map((c, i) => (
              <div key={c.classId} className="list-row" style={{ fontWeight: c.classId === s.user!.classId ? 700 : 400 }}>
                <span className="num" style={{ width: 18, fontWeight: 800, color: i === 0 ? 'var(--gold)' : 'var(--muted)' }}>{i + 1}</span>
                <span style={{ flex: 1 }}>{className(c.classId)}</span>
                <span className="small muted num">평균 {c.avgStudyHours}h · 참여 {c.participatingStudy}/{c.members}</span>
                <span className="num" style={{ width: 54, textAlign: 'right' }}>{fmt1(studyScore(c))}</span>
              </div>))}
        </div>
      </section>

      <div className="section-title">시험 기간</div>
      <section className="card stack">
        <div className="grid2">
          <div className="field"><label htmlFor="ex1">시작</label><input id="ex1" type="date" className="input" value={ex1} onChange={(e) => setEx1(e.target.value)} /></div>
          <div className="field"><label htmlFor="ex2">끝</label><input id="ex2" type="date" className="input" value={ex2} onChange={(e) => setEx2(e.target.value)} /></div>
        </div>
        <button className="btn soft" disabled={!ex1 || !ex2 || ex2 < ex1} onClick={() => { addExam(ex1, ex2); setEx1(''); setEx2(''); toast('시험 기간을 등록했어요. 그동안 연속 기록이 끊기지 않아요'); }}>시험 기간 등록</button>
        {s.exams.map((e) => <div key={e.start} className="small"><span className="tag blue">등록됨</span> {e.start} ~ {e.end}</div>)}
        <span className="tiny muted">등록하면 피드에 "이번 주 시험 보는 친구들"로 올라가요.</span>
      </section>

      <Sheet open={breakOpen} onClose={() => setBreakOpen(false)} label="쉬는 시간">
        <h2 className="title">1시간 공부 완료! 쉬는 시간이에요</h2>
        <div style={{ background: 'var(--peach)', borderRadius: 20, padding: 20, fontFamily: 'var(--serif)', fontSize: 18, lineHeight: 1.8 }}>
          오늘 맥체인 {verse.ref}을 펼쳐 볼까요?
        </div>
        <button className="btn full" onClick={() => { takeBreakBible(); setBreakOpen(false); toast('쉬는 시간 성경 +1'); nav('/read/3'); }}>
          <Icon name="book" /> 성경 열기
        </button>
        <p className="tiny muted" style={{ margin: 0 }}>성경 버튼을 눌러야 다음 공부 시간이 이어져요. 성경을 다 읽고 공부 탭으로 돌아와 다시 시작하세요.</p>
      </Sheet>
    </main>
  );
}
