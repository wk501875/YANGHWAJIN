import { useState } from 'react';
import * as data from '../api/data';
import { useApp } from '../store/AppStore';
import { useRemote } from '../lib/useRemote';
import { Icon } from '../components/Icon';
import { className, PageHead } from '../components/ui';

const dayKey = (d: data.AttendDay) => `${d.day}|${d.kind}`;
const dayLabel = (d: data.AttendDay) => { const [, m, dd] = d.day.split('-').map(Number); return `${m}.${dd} ${d.kind === 'sat' ? '토' : '주일'}`; };

/** 다음 토요일 (KST, 오늘이 토요일이면 오늘) → "12.5" */
const nextSat = () => { const d = new Date(Date.now() + 9 * 3600e3); d.setUTCDate(d.getUTCDate() + ((6 - d.getUTCDay() + 7) % 7)); return `${d.getUTCMonth() + 1}.${d.getUTCDate()}`; };

/** 선생님 출석 체크: 날짜와 분반을 고르고 학생 이름을 누르면 구글 출석부의 그 칸에 바로 표시돼요. */
export function Attendance() {
  const { s, toast } = useApp();
  const sheet = useRemote(data.attendanceSheet, { configured: true, days: [], students: [] } as data.AttendanceSheet);
  const [pickedDay, setDay] = useState('');
  const [pickedCls, setCls] = useState('');
  const [over, setOver] = useState<Record<string, boolean>>({}); // 누른 뒤 바뀐 값 (출석부에 쓰는 중이거나 쓴 값)
  const [busy, setBusy] = useState<Record<string, boolean>>({});

  const { days, students } = sheet.data;
  const day = days.find((d) => dayKey(d) === pickedDay) ?? days[0];
  const classes = [...new Set(students.map((x) => x.cls))];
  const mine = className(s.user!.classId);
  const cls = classes.includes(pickedCls) ? pickedCls : classes.includes(mine) ? mine : classes[0] ?? '';
  const list = students.filter((x) => x.cls === cls);
  const key = (x: data.AttendStudent) => `${day ? dayKey(day) : ''}|${x.cls}|${x.name}`;
  const isOn = (x: data.AttendStudent) => over[key(x)] ?? (day ? !!x[day.kind][day.day] : false);
  const count = list.filter(isOn).length;

  const toggle = (x: data.AttendStudent) => {
    if (!day) return;
    const k = key(x), next = !isOn(x);
    setOver((o) => ({ ...o, [k]: next }));
    setBusy((b) => ({ ...b, [k]: true }));
    data.checkAttendance({ date: day.day, kind: day.kind, name: x.name, cls: x.cls, present: next })
      .catch((e) => { setOver((o) => ({ ...o, [k]: !next })); toast(e.message); })
      .finally(() => setBusy((b) => ({ ...b, [k]: false })));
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
      {sheet.loading && days.length === 0 && <section className="card"><span className="small muted">출석부를 불러오는 중이에요…</span></section>}

      {days.length > 0 && (
        <>
          <div className="chips" role="group" aria-label="날짜">
            {days.slice(0, 8).map((d) => <button key={dayKey(d)} className="chip" aria-pressed={day === d} onClick={() => setDay(dayKey(d))}>{dayLabel(d)}</button>)}
          </div>
          <div className="chips" role="group" aria-label="분반">
            {classes.map((c) => <button key={c} className="chip" aria-pressed={cls === c} onClick={() => setCls(c)}>{c}{c === mine ? ' · 우리 반' : ''}</button>)}
          </div>

          <section className="card stack g6">
            <div className="card-head"><h3>{cls}</h3><span className="small muted num">참석 {count} / {list.length}명</span></div>
            <div>
              {list.map((x) => {
                const on = isOn(x);
                return (
                  <button key={x.name} className="list-row roomy row-btn" aria-pressed={on} disabled={busy[key(x)]} onClick={() => toggle(x)}>
                    <span className={`check-box ${on ? 'on' : ''}`}>{on && <Icon name="check" size={15} stroke={3} />}</span>
                    <span className={`f1 fs17 semi ${on ? 'ink' : 'ink-muted'}`}>{x.name}</span>
                    <span className="small muted">{busy[key(x)] ? '저장 중…' : on ? '참석' : ''}</span>
                  </button>
                );
              })}
            </div>
            <span className="tiny muted">이름을 누르면 구글 출석부의 {day ? dayLabel(day) : ''} 칸에 바로 표시돼요. 한 번 더 누르면 지워져요.</span>
          </section>
        </>
      )}
    </main>
  );
}
