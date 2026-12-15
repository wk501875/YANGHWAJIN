import { useEffect, useState } from 'react';
import * as data from '../api/data';
import { useRemote } from '../lib/useRemote';
import { useApp } from '../store/AppStore';
import { PageHead } from '../components/ui';
import { DEFAULT_ROLES, emptyDuty, isMine, monthKey, parseNames, shiftMonth, type DutyData } from '../lib/duty';

const monthLabel = (k: string) => `${Number(k.slice(5))}월`;

export function OfficerBoard() {
  const { s, toast } = useApp();
  const u = s.user!;
  const staff = u.role === 'teacher' || u.role === 'admin';
  const [month, setMonth] = useState(monthKey(new Date()));
  const [editing, setEditing] = useState(false);
  const { data: duty, loading, error, reload } = useRemote(() => data.getDuty(month), null, [month]);
  const me = u.username;

  const mineSunday = duty?.sunday.filter((r) => isMine(r.names, me)) ?? [];
  const mineMac = duty?.mac.filter((r) => isMine(r.names, me)) ?? [];

  return (
    <main className="page">
      <PageHead back title="임원 게시판" right={<span className="tag blue">임원 · 교사만</span>} />
      <div className="row between">
        <button className="btn soft sm" onClick={() => { setEditing(false); setMonth(shiftMonth(month, -1)); }} aria-label="이전 달">‹</button>
        <h3 className="m0">{monthLabel(month)} 학생 임원 당번</h3>
        <button className="btn soft sm" onClick={() => { setEditing(false); setMonth(shiftMonth(month, 1)); }} aria-label="다음 달">›</button>
      </div>

      {error && <div className="card small muted">{error}</div>}

      {editing ? (
        <DutyEditor month={month} initial={duty} onDone={(saved) => { setEditing(false); if (saved) { toast('당번표를 저장했어요'); reload(); } }} />
      ) : (
        <>
          {(mineSunday.length > 0 || mineMac.length > 0) && (
            <section className="card stack g6">
              <span className="label">내 당번</span>
              {mineSunday.map((r) => <div key={r.role} className="semi">주일 · {r.role}</div>)}
              {mineMac.map((r) => <div key={r.day} className="semi">맥체인 · {r.day}요일</div>)}
            </section>
          )}
          {!duty && !loading && <section className="card small muted">{monthLabel(month)} 당번표가 아직 없어요.{staff ? ' 아래 버튼으로 입력해 주세요.' : ' 선생님이 입력하면 여기에 보여요.'}</section>}
          {duty && (
            <>
              <section className="card stack">
                <h3 className="m0 fs15">주일</h3>
                <table className="table fs14">
                  <tbody>
                    {duty.sunday.map((r) => (
                      <tr key={r.role}>
                        <td>{r.role}</td>
                        <td className={isMine(r.names, me) ? 'blue bold' : ''}>{r.names.join(', ') || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
              <section className="card stack">
                <h3 className="m0 fs15">맥체인</h3>
                <table className="table fs14">
                  <tbody>
                    {duty.mac.map((r) => (
                      <tr key={r.day}>
                        <td className="nowrap">{r.day}</td>
                        <td className={isMine(r.names, me) ? 'blue bold' : ''}>{r.names.join(', ') || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            </>
          )}
          {staff && <button className="btn full" onClick={() => setEditing(true)}>{duty ? `${monthLabel(month)} 당번표 수정` : `${monthLabel(month)} 당번표 입력`}</button>}
          <span className="tiny muted">당번 하루 전 저녁 9시에 해당 학생에게 알림이 가요. 이름 뒤의 B·S·T는 빼고 앱 가입 이름과 맞춰요.</span>
        </>
      )}
    </main>
  );
}

function DutyEditor({ month, initial, onDone }: { month: string; initial: DutyData | null; onDone: (saved: boolean) => void }) {
  const { toast } = useApp();
  const [d, setD] = useState<DutyData>(initial ?? emptyDuty());
  const [busy, setBusy] = useState(false);
  useEffect(() => { setD(initial ?? emptyDuty()); }, [initial]);
  const [text, setText] = useState<Record<string, string>>({});
  const val = (k: string, names: string[]) => text[k] ?? names.join(', ');
  const set = (k: string, v: string) => setText((t) => ({ ...t, [k]: v }));

  async function save() {
    const out: DutyData = {
      sunday: d.sunday.filter((r) => r.role.trim()).map((r, i) => ({ role: r.role.trim(), names: parseNames(val(`s${i}`, r.names)) })),
      mac: d.mac.map((r, i) => ({ day: r.day, names: parseNames(val(`m${i}`, r.names)) })),
    };
    setBusy(true);
    try { await data.saveDuty(month, out); onDone(true); } catch (e) { toast(e instanceof Error ? e.message : '저장하지 못했어요'); setBusy(false); }
  }

  return (
    <>
      <section className="card stack">
        <h3 className="m0 fs15">주일 (역할 · 이름)</h3>
        {d.sunday.map((r, i) => (
          <div key={i} className="stack g6">
            <div className="row g6">
              <input className="input" value={r.role} aria-label="역할" onChange={(e) => setD({ ...d, sunday: d.sunday.map((x, j) => (j === i ? { ...x, role: e.target.value } : x)) })} />
              <button className="btn soft sm" onClick={() => setD({ ...d, sunday: d.sunday.filter((_, j) => j !== i) })} aria-label="역할 삭제">삭제</button>
            </div>
            <input className="input" placeholder="이름 (여러 명은 쉼표로)" value={val(`s${i}`, r.names)} onChange={(e) => set(`s${i}`, e.target.value)} aria-label={`${r.role} 이름`} />
          </div>
        ))}
        <button className="btn soft sm" onClick={() => setD({ ...d, sunday: [...d.sunday, { role: '', names: [] }] })}>역할 추가</button>
        {d.sunday.length === 0 && <button className="btn soft sm" onClick={() => setD({ ...d, sunday: DEFAULT_ROLES.map((role) => ({ role, names: [] })) })}>기본 역할 채우기</button>}
      </section>
      <section className="card stack">
        <h3 className="m0 fs15">맥체인 (요일 · 이름)</h3>
        {d.mac.map((r, i) => (
          <div key={r.day} className="field">
            <label htmlFor={`m${i}`}>{r.day}요일</label>
            <input id={`m${i}`} className="input" placeholder="이름" value={val(`m${i}`, r.names)} onChange={(e) => set(`m${i}`, e.target.value)} />
          </div>
        ))}
      </section>
      <div className="row g8">
        <button className="btn soft" disabled={busy} onClick={() => onDone(false)}>취소</button>
        <button className="btn grow" disabled={busy} onClick={save}>{busy ? '저장 중…' : '저장'}</button>
      </div>
    </>
  );
}
