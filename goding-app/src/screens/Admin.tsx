import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import type { Role } from '../api/types';
import * as data from '../api/data';
import { useApp } from '../store/AppStore';
import { useRemote } from '../lib/useRemote';
import { fmt1, isSolo, rank, studyScore, wordScore } from '../lib/scoring';
import { className, classList, ConfirmButton, NameTag, PageHead, Sheet } from '../components/ui';

const ROLES: Array<[Role, string]> = [['student', '학생'], ['officer', '학생 임원'], ['teacher', '교사(관리자)'], ['admin', '최고 관리자']];

export function Admin() {
  const { s, toast } = useApp();
  const u = s.user!;
  const isAdmin = u.role === 'admin';
  const members = useRemote(data.listMembers, []);
  const gyoje = useRemote(data.pendingGyoje, []);
  const anon = useRemote(data.listAnon, []);
  const status = useRemote(data.studentStatus, { rows: [], source: 'app', sheetConfigured: false } as data.StatusResult);
  const rows = status.data.rows;
  const sheetMode = status.data.source === 'sheet';
  const inactive = useRemote(data.inactiveThisWeek, []);
  const unposted = useRemote(data.unpostedGyoje, []);
  const unsheeted = useRemote(data.unsheetedGyoje, []);
  const { data: roster } = useRemote(data.listRoster, []);
  const onRoster = (m: data.MemberRow) => roster.find((r) => r.name === m.name && r.sex === m.sex);
  const { data: scores } = useRemote(data.classScores, []);
  const { data: suggestions } = useRemote(() => data.listSuggestions(''), []);
  // 홈 카드에서 #approve, #gyoje, #inactive로 들어오면 그 칸으로 (목록이 그려진 뒤에)
  const { hash } = useLocation();
  const ready = !members.loading && !gyoje.loading && !inactive.loading;
  useEffect(() => {
    if (hash && ready) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [hash, ready]);
  const [pick, setPick] = useState<Record<string, string>>({});
  const [note, setNote] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<data.MemberRow | null>(null);
  const [filter, setFilter] = useState('');
  // 담임 선생님은 학생 현황을 우리 반부터 봐요. 전체로 바꾸면 우리 반이 맨 위.
  const myClass = u.classId && rows.some((r) => r.who.classId === u.classId) ? u.classId : null;
  const [allClasses, setAllClasses] = useState(false);
  const shown = !myClass ? rows
    : allClasses ? [...rows.filter((r) => r.who.classId === myClass), ...rows.filter((r) => r.who.classId !== myClass)]
    : rows.filter((r) => r.who.classId === myClass);

  const pendingMembers = members.data.filter((m) => !m.approved && (m.classId || m.signupKind));
  const pendingGyoje = gyoje.data.filter((g) => g.gyoje?.status === 'pending');
  const classOnly = scores.filter((s) => !isSolo(s)); // 시상은 분반끼리만
  const word = rank(classOnly, wordScore, (x) => x.participatingRead)[0];
  const study = rank(classOnly, studyScore, (x) => x.participatingStudy)[0];
  const run = (p: Promise<unknown>, ok: string, after: () => void) => p.then(() => { toast(ok); after(); }).catch((e) => toast(e.message));

  const tiles: Array<[string, number, string]> = [
    ['가입 승인 대기', pendingMembers.length, '#approve'],
    ['교제록 승인 대기', pendingGyoje.length, '#gyoje'],
    ['답장 전 익명 기도', anon.data.filter((a) => !a.reply).length, '/board?tab=prayer'],
    ['새 기능 건의', suggestions.filter((x) => x.status === 'new').length, '/more/suggest'],
  ];

  return (
    <main className="page">
      <PageHead back title="관리자 홈" eyebrow={isAdmin ? '최고 관리자' : '관리자'} />
      <div className="grid2">
        {tiles.map(([label, n, to]) => (
          to.startsWith('#')
            ? <a key={label} href={to} className="card tight nodeco inherit" onClick={(e) => { e.preventDefault(); document.getElementById(to.slice(1))?.scrollIntoView({ behavior: 'smooth' }); }}>
                <div className={`mid num ${n ? 'danger' : 'ink'}`}>{n}</div><div className="small muted">{label}</div>
              </a>
            : <Link key={label} to={to} className="card tight nodeco inherit">
                <div className={`mid num ${n ? 'danger' : 'ink'}`}>{n}</div><div className="small muted">{label}</div>
              </Link>
        ))}
      </div>

      {/* 가입 승인 */}
      <section id="approve" className="card stack">
        <div className="row between"><h3>가입 승인</h3><span className="small muted">{pendingMembers.length}명</span></div>
        {pendingMembers.length === 0 && <span className="small muted">기다리는 사람이 없어요.</span>}
        {pendingMembers.map((m) => {
          const r = onRoster(m);
          const staffRoster = !!r && r.kind !== 'student';
          const teacherClaim = m.signupKind === 'teacher' && !staffRoster;
          const isTeacher = staffRoster || teacherClaim;
          const sel = pick[m.id] ?? m.classId;
          return (
          <div key={m.id} className="stack g8 divided">
            <div className="row between">
              <span><b>{m.name}</b>{isTeacher ? ' 선생님' : ''} <span className="muted small">· {m.sex} · 깨사모 {m.loginId}</span></span>
              {staffRoster
                ? <span className="tag green">명단 일치 · 교사</span>
                : teacherClaim
                  ? <span className="tag blue">선생님으로 가입 · 명단에 없음</span>
                  : r ? <span className="tag green">명단 일치 · {className(r.classId)}</span> : <span className="tag red">명단에 없음</span>}
            </div>
            <div className="row g8">
              <select className="input f1" aria-label="분반" value={sel} onChange={(e) => setPick({ ...pick, [m.id]: e.target.value })}>
                {isTeacher && <option value="">분반 없음</option>}
                {classList().filter((c) => isTeacher || c.name.includes(m.sex)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              {teacherClaim && !isAdmin
                ? <span className="tiny muted fnone">주임 선생님이 승인해요</span>
                : <button className="btn sm" disabled={!isTeacher && !sel} onClick={() => run(data.approveMember(m.id, sel || null, teacherClaim), `${m.name} 승인했어요`, members.reload)}>{teacherClaim ? '교사로 승인' : '승인'}</button>}
              <ConfirmButton label="거절" confirmLabel="정말 거절" onConfirm={() => run(data.rejectMember(m.id), '다시 고르도록 돌려보냈어요', members.reload)} />
            </div>
          </div>
          );
        })}
      </section>

      {/* 깨사모에 안 올라간 교제록 */}
      {unposted.data.length > 0 && (
        <section className="card stack g8">
          <div className="row between"><h3>깨사모에 안 올라간 교제록</h3><span className="small muted">{unposted.data.length}건</span></div>
          {unposted.data.map((g) => (
            <div key={g.id} className="row between g8">
              <span className="min0"><b>{g.title}</b><br /><span className="tiny muted">{g.by.name} 작성 · 작성자가 최근에 로그인했어야 올릴 수 있어요</span></span>
              <button className="btn sm" onClick={() => data.retryGyoje(g.id).then((r) => { toast(r.jbchPosted ? '깨사모 게시판에 올렸어요' : `아직 못 올렸어요${r.why ? ` (${r.why})` : ''}`); unposted.reload(); }).catch((e) => toast(e.message))}>다시 올리기</button>
            </div>
          ))}
        </section>
      )}

      {/* 출석부에 안 들어간 교제록 (연동된 뒤에만) */}
      {status.data.sheetConfigured && unsheeted.data.length > 0 && (
        <section className="card stack g8">
          <div className="row between"><h3>출석부 확인이 필요한 교제록</h3><span className="small muted">{unsheeted.data.length}건</span></div>
          {unsheeted.data.map((g) => (
            <div key={g.id} className="row between g8">
              <span className="min0"><b>{g.title}</b><br /><span className="tiny muted">{g.sheetNote ?? '아직 출석부에 반영되지 않았어요'}</span></span>
              <button className="btn sm" onClick={() => data.pushGyojeSheet(g.id).then((m) => { toast(data.sheetMessage(m) || '반영했어요'); unsheeted.reload(); status.reload(); }).catch((e) => toast(e.message))}>다시 반영</button>
            </div>
          ))}
          <span className="tiny muted">못 찾은 이름은 출석부에 직접 표시해 주세요. 이름이 출석부와 같으면 다시 반영으로 채워져요.</span>
        </section>
      )}

      {/* 교제록 승인 */}
      <section id="gyoje" className="card stack">
        <div className="row between"><h3>교제록 승인</h3><span className="small muted">{pendingGyoje.length}건</span></div>
        {pendingGyoje.length === 0 && <span className="small muted">기다리는 교제록이 없어요.</span>}
        {pendingGyoje.map((g) => (
          <div key={g.id} className="stack g8 divided">
            <div className="row between"><b>{g.title}</b><span className="tag blue">대기</span></div>
            <NameTag p={g.by} size={30} />
            {g.photoUrls.length > 0 && <div className="thumbs">{g.photoUrls.slice(0, 3).map((src) => <img key={src} src={src} alt="" loading="lazy" decoding="async" className="thumb" />)}</div>}
            <div className="small"><b>참석</b> {g.gyoje?.attend}명 · <b>말씀</b> {g.gyoje?.word}</div>
            <div className="small pre-line">{g.body}</div>
            <input className="input" placeholder="수정 요청 메모 (선택)" value={note[g.id] ?? ''} onChange={(e) => setNote({ ...note, [g.id]: e.target.value })} aria-label="수정 요청 메모" />
            <div className="row g8">
              <button className="btn f1" onClick={() => data.approveGyoje(g.id).then((r) => { toast([r.jbchPosted ? '승인했어요 · 깨사모 게시판에도 올라갔어요' : `승인했어요 · 깨사모에는 아직 안 올라갔어요${r.why ? ` (${r.why})` : ''}`, data.sheetMessage(r.sheet)].filter(Boolean).join(' · ')); unposted.reload(); unsheeted.reload(); gyoje.reload(); status.reload(); }).catch((e) => toast(e.message))}>승인</button>
              <button className="btn grey f1" onClick={() => run(data.reviseGyoje(g.id, note[g.id] ?? ''), '임원에게 수정 요청을 보냈어요', gyoje.reload)}>수정 요청</button>
            </div>
          </div>
        ))}
        <span className="tiny muted">승인하면 교제록은 쓴 사람 이름으로 깨사모 중고등부 게시판에, 기도부탁은 기도제목 탭에 올라가요.</span>
      </section>

      {/* 이번 주 한 번도 안 읽은 학생 */}
      <section id="inactive" className="card stack g6">
        <div className="row between"><h3>이번 주 아직 안 읽은 학생</h3><span className="small muted">월요일부터 · {inactive.data.length}명</span></div>
        {inactive.error && <span className="small danger">{inactive.error}</span>}
        {!inactive.loading && !inactive.error && inactive.data.length === 0 && <span className="small muted">모든 학생이 이번 주에 한 번 이상 읽었어요.</span>}
        {inactive.data.map((w) => <div key={w.userid} className="list-row"><span className="name">{w.name}</span><span className="name-sub"> · {className(w.classId)}</span></div>)}
        <span className="tiny muted">일요일 저녁 8시에 선생님께 숫자만 알림으로 가요. 이름은 여기서만 보여요.</span>
      </section>

      {/* 학생 현황 */}
      <section className="card">
        <div className="card-head"><h3>학생 현황 · 이번 달</h3><span className="tiny muted">{sheetMode ? '출석: 구글 출석부 기준' : '주일 출석은 출석부 연동 후'}</span></div>
        {status.data.sheetWhy && <span className="small danger">출석부를 읽지 못했어요: {status.data.sheetWhy}</span>}
        {myClass && (
          <div className="seg mt8" role="group" aria-label="보기 범위">
            <button aria-pressed={!allClasses} onClick={() => setAllClasses(false)}>우리 반 · {className(myClass)}</button>
            <button aria-pressed={allClasses} onClick={() => setAllClasses(true)}>전체</button>
          </div>
        )}
        {rows.length === 0 && <span className="small muted">승인된 학생이 아직 없어요.</span>}
        <div className="scroll-x">
          <table className="table">
            {rows.length > 0 && <thead><tr>{(sheetMode ? ['이름 · 분반', '토요교제', '주일', '맥체인', '공부'] : ['이름 · 분반', '토요교제', '맥체인', '공부']).map((h) => <th key={h}>{h}</th>)}</tr></thead>}
            <tbody>
              {shown.map((r) => (
                <tr key={r.who.userid}>
                  <td className="nowrap">
                    {r.missedTwo && <span title={sheetMode ? '토요교제 또는 주일 2번 연속 불참' : '토요교제 2번 연속 불참'} className="dot" />}
                    {r.who.name} <span className="muted">· {className(r.who.classId)}</span>{!r.joined && <span className="tag ml6">미가입</span>}
                  </td>
                  <td>{r.saturdays}/{r.saturdayTotal}</td>
                  {sheetMode && <td>{r.sundays ?? 0}/{r.sundayTotal ?? 0}</td>}
                  <td>{r.chapters}장</td>
                  <td>{r.hours}h</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {status.data.sheetConfigured && <Link to="/more/attendance" className="btn soft mt8 nodeco">출석 체크하기</Link>}
        <div className="tiny muted mt8">빨간 점: {sheetMode ? '토요교제 또는 주일 2번 연속 불참' : '토요교제 2번 연속 불참'} · 미가입: 분반 편성표에 있지만 아직 앱에 가입하지 않은 학생 ({rows.filter((r) => !r.joined).length}명)</div>
      </section>

      {/* 시상 */}
      <section className="card stack">
        <h3>이번 달 시상</h3>
        <div className="row between small"><span>말씀 랭킹 1위</span><b>{word ? `${className(word.classId)} · ${fmt1(wordScore(word))}점` : '아직 기록 없음'}</b></div>
        <div className="row between small"><span>공부 랭킹 1위</span><b>{study ? `${className(study.classId)} · ${fmt1(studyScore(study))}점` : '아직 기록 없음'}</b></div>
        {isAdmin
          ? <button className="btn" disabled={!word || !study} onClick={() => {
              const d = new Date(); const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
              run(data.announceAwards(month, { classId: word!.classId, score: wordScore(word!) }, { classId: study!.classId, score: studyScore(study!) }), '시상을 발표했어요', () => undefined);
            }}>확인하고 발표하기</button>
          : <span className="tiny muted">발표는 주임 선생님이 확인 후 해요.</span>}
        <span className="tiny muted">매달 1일 오전 9시에 지난달 시상이 자동으로 발표돼요. 전날 밤 선생님께 미리 알려 드리고, 동점이면 주임 선생님이 정해요.</span>
      </section>

      {/* 역할 지정 (최고 관리자) */}
      {isAdmin && (
        <section className="card stack g6">
          <div className="row between"><h3>회원과 역할</h3><span className="small muted">{members.data.filter((m) => m.approved).length}명</span></div>
          <input className="input" placeholder="이름 검색" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="이름 검색" />
          {members.data.filter((m) => m.approved && m.name.includes(filter)).map((m) => (
            <button key={m.id} className="list-row row-btn" onClick={() => setEditing(m)}>
              <span className="f1"><b>{m.name}</b> <span className="muted small">· {m.title || className(m.classId) || '분반 없음'}</span></span>
              <span className="tag">{ROLES.find((r) => r[0] === m.role)?.[1]}</span>
            </button>
          ))}
        </section>
      )}

      <Sheet open={!!editing} onClose={() => setEditing(null)} label="역할 바꾸기">
        {editing && <MemberEditor m={editing} onDone={() => { setEditing(null); members.reload(); }} />}
      </Sheet>
    </main>
  );
}

function MemberEditor({ m, onDone }: { m: data.MemberRow; onDone: () => void }) {
  const { toast } = useApp();
  const [role, setRole] = useState<Role>(m.role ?? 'student');
  const [classId, setClassId] = useState(m.classId);
  const [title, setTitle] = useState(m.title ?? '');
  return (
    <>
      <h2 className="title">{m.name}</h2>
      <div className="field"><label htmlFor="mr">역할</label>
        <select id="mr" className="input" value={role} onChange={(e) => setRole(e.target.value as Role)}>{ROLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      </div>
      <div className="field"><label htmlFor="mc">분반</label>
        <select id="mc" className="input" value={classId} onChange={(e) => setClassId(e.target.value)}>
          <option value="">분반 없음 (주임·차장)</option>
          {classList().map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      <div className="field"><label htmlFor="mt">직분 (관리용 메모, 앱에는 "선생님"으로만 보여요)</label><input id="mt" className="input" placeholder="예: 자매차장" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
      <button className="btn full" onClick={() => data.updateMember(m.id, { role, class_id: classId || null, title: classId ? null : title || null }).then(() => { toast('바꿨어요'); onDone(); }).catch((e) => toast(e.message))}>저장</button>
    </>
  );
}
