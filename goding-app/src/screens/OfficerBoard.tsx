import { useEffect, useState } from 'react';
import { useApp } from '../store/AppStore';
import { PageHead } from '../components/ui';
import { officerDuties, saveOfficerDuties, type DutyRow, type OfficerDuties } from '../api/data';

/** The roles and days the table starts with; teachers can rename, add or remove rows. */
const SUNDAY = ['공과말씀 전 찬양인도(2곡)', '암송', '토요교제 찬양인도', '반주', '칠판 닦기 및 정돈', '찬양책 배부'];
const DAYS = ['월', '화', '수', '목', '금', '토'];
const blank = (month: string): OfficerDuties => ({ month, sunday: SUNDAY.map((label) => ({ label, who: '' })), mcheyne: DAYS.map((label) => ({ label, who: '' })) });

const kst = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 7);
function shift(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}
const monthName = (month: string) => `${Number(month.slice(5))}월`;

export function OfficerBoard() {
  const { s, toast } = useApp();
  const staff = s.user!.role === 'teacher' || s.user!.role === 'admin';
  const [month, setMonth] = useState(kst);
  const [data, setData] = useState<OfficerDuties | null | undefined>(undefined);
  const [edit, setEdit] = useState<OfficerDuties | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let on = true;
    setData(undefined); setEdit(null);
    officerDuties(month).then((d) => on && setData(d), (e) => { if (on) { setData(null); toast(e.message); } });
    return () => { on = false; };
  }, [month, toast]);

  // 고치는 중에 탭을 닫거나 새로고침하면 한 번 묻기
  useEffect(() => {
    if (!edit) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [edit]);

  const startEdit = async (fromLast = false) => {
    if (!fromLast) { setEdit(structuredClone(data ?? blank(month))); return; }
    try {
      const prev = await officerDuties(shift(month, -1));
      if (!prev) { toast(`${monthName(shift(month, -1))} 당번표가 없어요`); return; }
      setEdit({ ...prev, month });
      toast('지난달 당번표를 가져왔어요. 저장해야 반영돼요');
    } catch (e) { toast((e as Error).message); }
  };
  const save = async () => {
    if (!edit) return;
    const clean = (rows: DutyRow[]) => rows.map((r) => ({ label: r.label.trim(), who: r.who.trim() })).filter((r) => r.label);
    const d = { month, sunday: clean(edit.sunday), mcheyne: clean(edit.mcheyne) };
    setBusy(true);
    try { await saveOfficerDuties(d); setData(d); setEdit(null); toast('저장했어요'); }
    catch (e) { toast((e as Error).message); }
    finally { setBusy(false); }
  };

  const shown = edit ?? data;
  return (
    <main className="page">
      <PageHead back title="임원 게시판" right={<span className="tag blue">임원 · 교사만</span>} />
      <div className="row between">
        <button className="btn grey sm" aria-label="지난달" disabled={!!edit} onClick={() => setMonth(shift(month, -1))}>‹</button>
        <h2 className="m0 fs17">{monthName(month)} 고등부 학생 임원 당번</h2>
        <button className="btn grey sm" aria-label="다음달" disabled={!!edit} onClick={() => setMonth(shift(month, 1))}>›</button>
      </div>

      {data === undefined ? <section className="card"><p className="m0 muted">불러오는 중…</p></section>
        : !shown ? (
          <section className="card stack">
            <p className="m0 muted">{monthName(month)} 당번표가 아직 없어요.</p>
            {staff && <div className="row g8">
              <button className="btn f1" onClick={() => startEdit()}>새로 만들기</button>
              <button className="btn soft f1" onClick={() => startEdit(true)}>지난달 복사</button>
            </div>}
          </section>
        ) : (
          <>
            <DutyCard title="주일" head="역할" rows={shown.sunday} editing={!!edit} labelPh="역할 이름"
              onChange={(rows) => edit && setEdit({ ...edit, sunday: rows })} />
            <DutyCard title="맥체인" head="요일" rows={shown.mcheyne} editing={!!edit} labelPh="요일"
              onChange={(rows) => edit && setEdit({ ...edit, mcheyne: rows })} />
            <p className="small muted center m0">나를 능하게 하신 그리스도 예수 우리 주께 내가 감사함은 나를 충성되이 여겨 내게 직분을 맡기심이니 (딤전 1:12)</p>
            {staff && (edit ? (
              <div className="row g8">
                <button className="btn grey f1" disabled={busy} onClick={() => setEdit(null)}>취소</button>
                <button className="btn f1" disabled={busy} onClick={save}>{busy ? '저장 중…' : '저장'}</button>
              </div>
            ) : <button className="btn soft full" onClick={() => startEdit()}>당번표 고치기</button>)}
          </>
        )}
    </main>
  );
}

function DutyCard({ title, head, rows, editing, labelPh, onChange }: {
  title: string; head: string; rows: DutyRow[]; editing: boolean; labelPh: string; onChange: (rows: DutyRow[]) => void;
}) {
  const set = (i: number, k: keyof DutyRow, v: string) => onChange(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <section className="card stack">
      <h3 className="m0 fs15">{title}</h3>
      {editing ? (
        <>
          {rows.map((r, i) => (
            <div key={i} className="row g8">
              <input className="input f1" aria-label={`${title} ${head} ${i + 1}`} placeholder={labelPh} value={r.label} onChange={(e) => set(i, 'label', e.target.value)} />
              <input className="input f1" aria-label={`${title} 당번 ${i + 1}`} placeholder="이름 (여럿은 쉼표로)" value={r.who} onChange={(e) => set(i, 'who', e.target.value)} />
              <button className="btn grey sm" aria-label={`${title} ${i + 1}번째 줄 지우기`} onClick={() => onChange(rows.filter((_, j) => j !== i))}>✕</button>
            </div>
          ))}
          <button className="btn grey sm" onClick={() => onChange([...rows, { label: '', who: '' }])}>+ 줄 추가</button>
        </>
      ) : rows.length === 0 ? <p className="m0 muted small">비어 있어요</p> : (
        <table className="table fs14">
          <thead><tr><th>{head}</th><th>당번</th></tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i}><td>{r.label}</td><td className="bold">{r.who || <span className="muted">-</span>}</td></tr>)}</tbody>
        </table>
      )}
    </section>
  );
}
