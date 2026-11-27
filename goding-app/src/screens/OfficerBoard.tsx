import { useState } from 'react';
import { useApp } from '../store/AppStore';
import { PageHead } from '../components/ui';

const ROWS = [
  ['12/5', '고1형제A', '고2자매A', '고3형제A'],
  ['12/12', '고1자매A', '고3형제A', '고1형제B'],
  ['12/19', '고2형제A', '고1자매A', '고2자매A'],
];

export function OfficerBoard() {
  const { toast } = useApp();
  const [ok, setOk] = useState(false);
  return (
    <main className="page">
      <PageHead back title="임원 게시판" right={<span className="tag blue">임원 · 교사만</span>} />
      <section className="card stack">
        <div className="row between"><h3 style={{ margin: 0, fontSize: 15 }}>12월 역할 배정표</h3><span className="small muted">확인 {ok ? 5 : 4}/6명</span></div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
            <thead><tr>{['날짜', '기도', '찬양 인도', '간식'].map((h) => <th key={h} style={{ textAlign: 'left', padding: '8px 6px', fontSize: 12, color: 'var(--muted)', borderBottom: '1px solid var(--line)' }}>{h}</th>)}</tr></thead>
            <tbody>{ROWS.map((r) => <tr key={r[0]}>{r.map((c, i) => <td key={i} style={{ padding: '10px 6px', borderBottom: '1px solid var(--line)', whiteSpace: 'nowrap' }}>{c}</td>)}</tr>)}</tbody>
          </table>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button className="btn soft" style={{ flex: 1 }} disabled={ok} onClick={() => { setOk(true); toast('확인했어요'); }}>{ok ? '확인함' : '확인했어요'}</button>
          <button className="btn" style={{ flex: 1 }} onClick={() => toast('배정표를 전체 공지로 보냈어요')}>공지로 보내기</button>
        </div>
      </section>
    </main>
  );
}
