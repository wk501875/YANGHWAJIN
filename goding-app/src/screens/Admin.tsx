import { Link } from 'react-router-dom';
import { PENDING_PRAYERS, SCORES, STUDENTS } from '../api/mock';
import { useApp } from '../store/AppStore';
import { fmt1, rank, studyScore, wordScore } from '../lib/scoring';
import { className, NameTag, PageHead } from '../components/ui';

/** ⚠️ = 주일 출석 또는 토요교제 2번 연속 불참 */
const twoMissed = (a: number[]) => a.some((v, i) => i > 0 && v === 0 && a[i - 1] === 0);

export function Admin() {
  const { s, approveGyoje, reviseGyoje, toast } = useApp();
  const u = s.user!;
  const g = s.pendingGyoje?.gyoje?.status === 'pending' ? s.pendingGyoje : null;
  const word = rank(SCORES, wordScore, (x) => x.participatingRead)[0];
  const study = rank(SCORES, studyScore, (x) => x.participatingStudy)[0];
  const anonOpen = s.anon.filter((a) => !a.reply).length;

  const tiles: Array<[string, number, string]> = [
    ['가입 승인 대기', 2, '/more/admin'],
    ['교제록 승인 대기', g ? 1 : 0, '/more/admin'],
    ['답장 전 익명 기도', anonOpen, '/board?tab=prayer'],
    ['새 기능 건의', s.suggestions.filter((x) => x.status === 'new').length, '/more/suggest'],
  ];

  return (
    <main className="page">
      <PageHead back title="관리자 홈" eyebrow={u.role === 'admin' ? '최고 관리자' : '관리자'} />
      <div className="grid2">
        {tiles.map(([label, n, to]) => (
          <Link key={label} to={to} className="card" style={{ textDecoration: 'none', color: 'inherit' }}>
            <div className="display num" style={{ fontSize: 28, color: n ? 'var(--danger)' : 'var(--ink)' }}>{n}</div>
            <div className="small muted">{label}</div>
          </Link>
        ))}
      </div>

      {g && (
        <section className="card stack" style={{ border: '1.5px solid var(--accent)' }}>
          <div className="row between"><h3 style={{ margin: 0, fontSize: 15 }}>교제록 승인 · {g.title}</h3><span className="tag blue">대기</span></div>
          <NameTag p={g.by} size={30} />
          <div className="small"><b>참석</b> {g.gyoje!.attend}/{g.gyoje!.total}명 · <b>말씀</b> {g.gyoje!.word}</div>
          <div className="small">{g.body}</div>
          <div className="stack" style={{ gap: 6 }}>
            {PENDING_PRAYERS.map((p) => <div key={p.text} className="small" style={{ background: 'var(--sunk)', borderRadius: 12, padding: '8px 12px' }}><b>{p.who.name}</b> · {p.text}</div>)}
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn" style={{ flex: 1 }} onClick={() => { approveGyoje(); toast('승인했어요 · 앱, 깨사모, 기도제목, 출석 시트에 반영돼요'); }}>승인</button>
            <button className="btn soft" style={{ flex: 1 }} onClick={() => { reviseGyoje(); toast('임원에게 수정 요청을 보냈어요'); }}>수정 요청</button>
          </div>
          <span className="tiny muted">승인하면 깨사모 중고등부 게시판에 쓴 임원 이름으로 올라가요.</span>
        </section>
      )}

      <section className="card">
        <div className="card-head"><h3>학생 현황 · 11월</h3><span className="tiny muted">주일 출석은 구글 시트</span></div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, fontVariantNumeric: 'tabular-nums' }}>
            <thead><tr>{['이름 · 분반', '주일', '토요교제', '맥체인', '공부'].map((h) => <th key={h} style={{ textAlign: 'left', padding: '8px 6px', fontSize: 12, color: 'var(--muted)', borderBottom: '1px solid var(--line)', whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
            <tbody>
              {STUDENTS.map((r) => {
                const warn = twoMissed(r.sunday) || twoMissed(r.saturday);
                return (
                  <tr key={r.who.userid}>
                    <td style={{ padding: '10px 6px', borderBottom: '1px solid var(--line)', whiteSpace: 'nowrap' }}>
                      {warn && <span title="2번 연속 불참" style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 4, background: 'var(--danger)', marginRight: 6 }} />}
                      {r.who.name} <span className="muted">· {className(r.who.classId)}</span>
                    </td>
                    <td style={{ padding: '10px 6px', borderBottom: '1px solid var(--line)' }}>{r.sunday.filter(Boolean).length}/4</td>
                    <td style={{ padding: '10px 6px', borderBottom: '1px solid var(--line)' }}>{r.saturday.filter(Boolean).length}/4</td>
                    <td style={{ padding: '10px 6px', borderBottom: '1px solid var(--line)' }}>{r.chapters}장</td>
                    <td style={{ padding: '10px 6px', borderBottom: '1px solid var(--line)' }}>{r.hours}h</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="tiny muted" style={{ marginTop: 8 }}>빨간 점: 주일 출석 또는 토요교제 2번 연속 불참</div>
      </section>

      <section className="card stack">
        <h3 style={{ margin: 0, fontSize: 15 }}>이번 달 시상</h3>
        <div className="row between small"><span>말씀왕 분반</span><b>{className(word.classId)} · {fmt1(wordScore(word))}점</b></div>
        <div className="row between small"><span>열공왕 분반</span><b>{className(study.classId)} · {fmt1(studyScore(study))}점</b></div>
        {u.role === 'admin'
          ? <button className="btn" style={{ background: 'var(--accent)' }} onClick={() => toast('시상을 발표했어요 · 공지와 알림이 나갔어요')}>확인하고 발표하기</button>
          : <span className="tiny muted">발표는 주임 선생님이 확인 후 해요.</span>}
      </section>
    </main>
  );
}
