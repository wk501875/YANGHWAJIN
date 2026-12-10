import { useState } from 'react';
import * as data from '../api/data';
import { useApp } from '../store/AppStore';
import { useRemote } from '../lib/useRemote';
import { className, PageHead } from '../components/ui';

const dayKey = (d: data.AttendDay) => `${d.day}|${d.kind}`;
const dayLabel = (d: data.AttendDay) => { const [, m, dd] = d.day.split('-').map(Number); return `${m}.${dd} ${d.kind === 'sat' ? '토' : '주일'}`; };

/** 다음 토요일 (KST, 오늘이 토요일이면 오늘) → "12.5" */
const nextSat = () => { const d = new Date(Date.now() + 9 * 3600e3); d.setUTCDate(d.getUTCDate() + ((6 - d.getUTCDay() + 7) % 7)); return `${d.getUTCMonth() + 1}.${d.getUTCDate()}`; };

const DONE: Record<data.AttendState, string> = { present: '참석으로 적었어요', absent: '불참으로 적었어요', none: '지웠어요' };

/** 선생님 출석 체크: 날짜와 분반을 고르고 학생마다 참석·불참을 누르면 구글 출석부의 그 칸에 바로 적혀요. */
export function Attendance() {
  const { s, toast } = useApp();
  const cached = data.lastAttendanceSheet();
  const sheet = useRemote(data.attendanceSheet, cached ?? ({ configured: true, days: [], students: [] } as data.AttendanceSheet));
  const [pickedDay, setDay] = useState('');
  const [pickedCls, setCls] = useState('');
  const [over, setOver] = useState<Record<string, data.AttendState>>({}); // 누른 뒤 바뀐 값 (출석부에 쓰는 중이거나 쓴 값)
  const [stage, setStage] = useState<Record<string, 'saving' | data.AttendState>>({}); // 출석부에 쓰는 중 → 다 썼어요 (잠깐 보여 주고 사라져요)
  const [bulk, setBulk] = useState(false);

  const { days, students } = sheet.data;
  const day = days.find((d) => dayKey(d) === pickedDay) ?? days[0];
  const classes = [...new Set(students.map((x) => x.cls))];
  const mine = className(s.user!.classId);
  const cls = classes.includes(pickedCls) ? pickedCls : classes.includes(mine) ? mine : classes[0] ?? '';
  const list = students.filter((x) => x.cls === cls);
  const key = (x: data.AttendStudent) => `${day ? dayKey(day) : ''}|${x.cls}|${x.name}`;
  const stateOf = (x: data.AttendStudent): data.AttendState => over[key(x)] ?? (day ? data.attendState(x, day) : 'none');
  const n = { present: 0, absent: 0, none: 0 };
  for (const x of list) n[stateOf(x)]++;
  const rest = list.filter((x) => stateOf(x) === 'none' && stage[key(x)] !== 'saving');

  const done = (ks: string[], st: data.AttendState) => {
    setStage((b) => { const c = { ...b }; for (const k of ks) c[k] = st; return c; });
    try { navigator.vibrate?.(15); } catch { /* 진동 없음 */ }
    window.setTimeout(() => setStage((b) => { const c = { ...b }; for (const k of ks) if (c[k] !== 'saving') delete c[k]; return c; }), 1800);
  };
  const undo = (ks: string[], prev: Record<string, data.AttendState>, e: Error) => {
    setOver((o) => ({ ...o, ...prev }));
    setStage((b) => { const c = { ...b }; for (const k of ks) delete c[k]; return c; });
    toast(e.message);
  };

  /** 참석·불참 버튼: 같은 걸 한 번 더 누르면 빈칸으로 */
  const pick = (x: data.AttendStudent, want: 'present' | 'absent') => {
    if (!day) return;
    const k = key(x), prev = stateOf(x), next: data.AttendState = prev === want ? 'none' : want;
    setOver((o) => ({ ...o, [k]: next }));
    setStage((b) => ({ ...b, [k]: 'saving' }));
    data.checkAttendance({ date: day.day, kind: day.kind, name: x.name, cls: x.cls, state: next })
      .then(() => done([k], next))
      .catch((e) => undo([k], { [k]: prev }, e));
  };

  /** 아직 안 적은 학생 모두 불참으로 */
  const absentAll = () => {
    if (!day || !rest.length) return;
    const ks = rest.map(key), prev = Object.fromEntries(ks.map((k) => [k, 'none' as const]));
    setBulk(true);
    setOver((o) => ({ ...o, ...Object.fromEntries(ks.map((k) => [k, 'absent' as const])) }));
    setStage((b) => ({ ...b, ...Object.fromEntries(ks.map((k) => [k, 'saving' as const])) }));
    data.absentRest({ date: day.day, kind: day.kind, cls, names: rest.map((x) => x.name) })
      .then(() => done(ks, 'absent'))
      .catch((e) => undo(ks, prev, e))
      .finally(() => setBulk(false));
  };

  return (
    <main className="page">
      <PageHead back title="출석 체크" eyebrow="토요교제 · 주일" />
      {!sheet.data.configured && <section className="card"><span className="small muted">구글 출석부 연동 전이에요. 관리자에게 연동을 부탁해 주세요.</span></section>}
      {sheet.data.why && <section className="card"><span className="small danger">출석부를 읽지 못했어요: {sheet.data.why}</span></section>}
      {sheet.data.configured && !sheet.loading && !sheet.data.why && days.length === 0 && (
        <section className="card stack g6">
          {students.length > 0
            ? <><b>{nextSat()} 토요일부터 체크할 수 있어요</b><span className="small muted">출석부에 이번 달 탭은 있는데, 아직 지난 토요일·주일이 없어요. 그날이 되면 여기에 날짜가 생겨요.</span></>
            : <span className="small muted">이번 달 출석부 탭을 찾지 못했어요. 출석부에 새 달 탭을 만들고 A1에 "2027 1월"처럼 연도와 월을 적어 주세요.</span>}
        </section>
      )}
      {sheet.loading && days.length === 0 && (
        <section className="card stack g10" aria-busy="true">
          <span className="small muted">구글 출석부를 불러오는 중이에요… (몇 초 걸려요)</span>
          <div className="load-bar"><span /></div>
        </section>
      )}
      {sheet.loading && days.length > 0 && <div className="load-bar thin" role="status" aria-label="출석부를 새로 불러오는 중"><span /></div>}

      {days.length > 0 && (
        <>
          <div className="chips" role="group" aria-label="날짜">
            {days.slice(0, 8).map((d) => <button key={dayKey(d)} className="chip" aria-pressed={day === d} onClick={() => setDay(dayKey(d))}>{dayLabel(d)}</button>)}
          </div>
          <div className="chips" role="group" aria-label="분반">
            {classes.map((c) => <button key={c} className="chip" aria-pressed={cls === c} onClick={() => setCls(c)}>{c}{c === mine ? ' · 우리 반' : ''}</button>)}
          </div>

          <section className="card stack g6">
            <div className="card-head"><h3>{cls}</h3><span className="small muted num">참석 {n.present} · 불참 {n.absent}{n.none ? ` · 안 적음 ${n.none}` : ''}</span></div>
            <div>
              {list.map((x) => {
                const st = stateOf(x);
                const sg = stage[key(x)];
                return (
                  <div key={x.name} className={`list-row roomy att-row ${sg ? `att-${sg === 'saving' ? 'saving' : sg === 'none' ? 'off' : 'on'}` : ''}`} aria-busy={sg === 'saving'}>
                    <span className="f1 min0">
                      <span className={`fs17 semi block ${st === 'present' ? 'ink' : 'ink-muted'}`}>{x.name}</span>
                      <span className={`tiny ${sg && sg !== 'saving' && sg !== 'none' ? 'good-ink bold' : 'muted'}`} aria-live="polite">
                        {sg === 'saving' ? '출석부에 쓰는 중' : sg ? DONE[sg] : st === 'none' ? '아직 안 적었어요' : ''}
                      </span>
                    </span>
                    <span className="att-pick" role="group" aria-label={`${x.name} 출석`}>
                      <button className="att-yes" aria-pressed={st === 'present'} disabled={sg === 'saving'} onClick={() => pick(x, 'present')}>참석</button>
                      <button className="att-no" aria-pressed={st === 'absent'} disabled={sg === 'saving'} onClick={() => pick(x, 'absent')}>불참</button>
                    </span>
                    {sg && <span className="att-gauge" aria-hidden="true"><span /></span>}
                  </div>
                );
              })}
            </div>
            {rest.length > 0 && (
              <button className="btn soft" disabled={bulk} onClick={absentAll}>안 적은 {rest.length}명 모두 불참으로</button>
            )}
            <span className="tiny muted">누르면 구글 출석부의 {day ? dayLabel(day) : ''} 칸에 바로 적혀요. 같은 버튼을 한 번 더 누르면 빈칸으로 돌아가요.</span>
          </section>
        </>
      )}
    </main>
  );
}
