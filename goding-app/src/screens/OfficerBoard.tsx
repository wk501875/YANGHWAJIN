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
        <div className="row between"><h3 className="m0 fs15">12월 역할 배정표</h3><span className="small muted">확인 {ok ? 5 : 4}/6명</span></div>
        <div className="scroll-x">
          <table className="table fs14">
            <thead><tr>{['날짜', '기도', '찬양 인도', '간식'].map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>{ROWS.map((r) => <tr key={r[0]}>{r.map((c, i) => <td key={i} className="nowrap">{c}</td>)}</tr>)}</tbody>
          </table>
        </div>
        <div className="row g8">
          <button className="btn soft f1" disabled={ok} onClick={() => { setOk(true); toast('확인했어요'); }}>{ok ? '확인함' : '확인했어요'}</button>
          <button className="btn f1" onClick={() => toast('배정표를 전체 공지로 보냈어요')}>공지로 보내기</button>
        </div>
      </section>
    </main>
  );
}
