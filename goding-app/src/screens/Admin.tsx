import { useEffect, useRef, useState, type ReactNode } from 'react';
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
  const rosterR = useRemote(data.listRoster, []);
  const roster = rosterR.data;
  const onRoster = (m: data.MemberRow) => roster.find((r) => r.name === m.name && r.sex === m.sex);
  const { data: scores } = useRemote(data.classScores, []);
  const { data: suggestions } = useRemote(() => data.listSuggestions(''), []);
  // 홈 카드에서 #approve, #gyoje, #inactive로 들어오면 그 칸으로 (목록이 그려진 뒤에)
  const { hash } = useLocation();
  const ready = !members.loading && !gyoje.loading && !inactive.loading;
  const scrolledFor = useRef(''); // 같은 주소로는 한 번만 이동 (승인 후 다시 불러와도 화면이 튀지 않게)
  useEffect(() => {
    if (!hash || !ready || scrolledFor.current === hash) return;
    scrolledFor.current = hash;
    document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [hash, ready]);
  const [busy, setBusy] = useState<string | null>(null); // 처리 중인 항목 (두 번 눌러도 한 번만)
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
  const run = (p: Promise<unknown>, ok: string, after: () => void, id = 'x') => { setBusy(id); return p.then(() => { toast(ok); after(); }).catch((e) => toast(e.message)).finally(() => setBusy(null)); };
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  /** 불러오는 중·실패·비었음을 구분해서 보여 줘요. 실패를 "없어요"로 보이게 하지 않아요. */
  const state = (q: { loading: boolean; error: string; reload: () => void }, empty: boolean, emptyText: string): ReactNode =>
    q.loading ? <span className="small muted">불러오는 중…</span>
    : q.error ? <span className="small danger row g8">불러오지 못했어요 <button className="linkbtn small" onClick={q.reload}>다시 시도</button></span>
    : empty ? <span className="small muted">{emptyText}</span> : null;

  // 빨간 숫자는 지금 내가 처리할 일(가입·교제록)만. 나머지는 파란색.
  const tiles: Array<[string, number | null, string, boolean]> = [
    ['가입 승인 대기', members.loading || members.error ? null : pendingMembers.length, '#approve', true],
    ['교제록 승인 대기', gyoje.loading || gyoje.error ? null : pendingGyoje.length, '#gyoje', true],
    ['답장 전 익명 기도', anon.loading || anon.error ? null : anon.data.filter((a) => !a.reply).length, '/board?tab=prayer', false],
    ['새 기능 건의', suggestions.filter((x) => x.status === 'new').length, '/more/suggest', false],
  ];
  const tileNum = (n: number | null, urgent: boolean) => <div className={`mid num ${n === null ? 'muted' : n ? (urgent ? 'danger' : 'blue') : 'ink'}`}>{n ?? '–'}</div>;
  const tie = (list: typeof classOnly, f: (x: (typeof classOnly)[number]) => number) => {
    const top = list.length ? Math.max(...list.map(f)) : 0;
    const same = list.filter((x) => f(x) === top && top > 0);
    return same.length > 1 ? same.map((x) => className(x.classId)).join(' · ') : '';
  };

  return (
    <main className="page">
      <PageHead back title="관리자 홈" eyebrow={isAdmin ? '최고 관리자' : '관리자'} />
      <div className="grid2">
        {tiles.map(([label, n, to, urgent]) => (
          to.startsWith('#')
            ? <a key={label} href={to} className="card tight nodeco inherit" onClick={(e) => { e.preventDefault(); const el = document.getElementById(to.slice(1)); el?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' }); el?.focus({ preventScroll: true }); }}>
                {tileNum(n, urgent)}<div className="small muted">{label}</div>
              </a>
            : <Link key={label} to={to} className="card tight nodeco inherit">
                {tileNum(n, urgent)}<div className="small muted">{label}</div>
              </Link>
        ))}
      </div>

      {/* 가입 승인 */}
      <section id="approve" className="card stack" tabIndex={-1}>
        <div className="row between"><h2 className="h3">가입 승인</h2><span className="small muted">{pendingMembers.length}명</span></div>
        {state(members, pendingMembers.length === 0, '기다리는 사람이 없어요.')}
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
                  : rosterR.loading ? <span className="tag">명단 확인 중</span>
                  : rosterR.error ? <span className="tag">명단을 못 불러왔어요</span>
                  : r ? <span className="tag green">명단 일치 · {className(r.classId)}</span> : <span className="tag red">명단에 없음</span>}
            </div>
            <div className="row g8">
              <select className="input f1" aria-label={`${m.name} 분반`} value={sel} onChange={(e) => setPick({ ...pick, [m.id]: e.target.value })}>
                {isTeacher && <option value="">분반 없음</option>}
                {classList().filter((c) => isTeacher || c.name.includes(m.sex)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              {teacherClaim && !isAdmin
                ? <span className="tiny muted fnone">주임 선생님이 승인해요</span>
                : <button className="btn sm" aria-label={`${m.name} ${teacherClaim ? '교사로 승인' : '승인'}`} disabled={busy === m.id || (!isTeacher && !sel)} onClick={() => run(data.approveMember(m.id, sel || null, teacherClaim), `${m.name} 승인했어요`, members.reload, m.id)}>{teacherClaim ? '교사로 승인' : '승인'}</button>}
              <ConfirmButton className="btn grey sm w-confirm" label="돌려보내기" confirmLabel="정말 돌려보낼까요?" ariaLabel={`${m.name} 돌려보내기`} onConfirm={() => run(data.rejectMember(m.id), '다시 고르도록 돌려보냈어요', members.reload, m.id)} />
            </div>
          </div>
          );
        })}
      </section>

      {/* 깨사모에 안 올라간 교제록 */}
      {unposted.data.length > 0 && (
        <section className="card stack g8">
          <div className="row between"><h2 className="h3">깨사모에 안 올라간 교제록</h2><span className="small muted">{unposted.data.length}건</span></div>
          {unposted.data.map((g) => (
            <div key={g.id} className="row between g8">
              <span className="min0"><b>{g.title}</b><br /><span className="tiny muted">{g.by.name} 학생이 앱에 다시 로그인한 뒤에 올릴 수 있어요</span></span>
              <button className="btn sm" disabled={busy === g.id} onClick={() => { setBusy(g.id); data.retryGyoje(g.id).then((r) => { toast(r.jbchPosted ? '깨사모 게시판에 올렸어요' : `아직 못 올렸어요. ${g.by.name} 학생이 앱에 다시 로그인하면 올릴 수 있어요`); unposted.reload(); }).catch((e) => toast(e.message)).finally(() => setBusy(null)); }}>{busy === g.id ? '올리는 중…' : '다시 올리기'}</button>
            </div>
          ))}
        </section>
      )}

      {/* 출석부에 안 들어간 교제록 (연동된 뒤에만) */}
      {status.data.sheetConfigured && unsheeted.data.length > 0 && (
        <section className="card stack g8">
          <div className="row between"><h2 className="h3">출석부 확인이 필요한 교제록</h2><span className="small muted">{unsheeted.data.length}건</span></div>
          {unsheeted.data.map((g) => (
            <div key={g.id} className="row between g8">
              <span className="min0"><b>{g.title}</b><br /><span className="tiny muted">{g.sheetNote ?? '아직 출석부에 반영되지 않았어요'}</span></span>
              <button className="btn sm" disabled={busy === g.id} onClick={() => { setBusy(g.id); data.pushGyojeSheet(g.id).then((m) => { toast(data.sheetMessage(m) || '반영했어요'); unsheeted.reload(); status.reload(); }).catch((e) => toast(e.message)).finally(() => setBusy(null)); }}>{busy === g.id ? '반영 중…' : '다시 반영'}</button>
            </div>
          ))}
          <span className="tiny muted">못 찾은 이름은 출석부에 직접 표시해 주세요. 이름이 출석부와 같으면 다시 반영으로 채워져요.</span>
        </section>
      )}

      {/* 교제록 승인 */}
      <section id="gyoje" className="card stack" tabIndex={-1}>
        <div className="row between"><h2 className="h3">교제록 승인</h2><span className="small muted">{pendingGyoje.length}건</span></div>
        {state(gyoje, pendingGyoje.length === 0, '기다리는 교제록이 없어요.')}
        {pendingGyoje.map((g) => (
          <div key={g.id} className="stack g8 divided">
            <div className="row between"><b>{g.title}</b><span className="tag blue">대기</span></div>
            <NameTag p={g.by} size={30} />
            {g.photoUrls.length > 0 && <div className="thumbs">{g.photoUrls.slice(0, 3).map((src, k) => <img key={src} src={src} alt={`교제록 사진 ${k + 1}`} loading="lazy" decoding="async" className="thumb" />)}</div>}
            {g.photoUrls.length > 3 && <span className="tiny muted">사진 {g.photoUrls.length - 3}장 더 있어요</span>}
            <div className="small"><b>참석</b> {g.gyoje?.attend}명 · <b>말씀</b> {g.gyoje?.word}</div>
            <div className="small pre-line">{g.body}</div>
            <input className="input" placeholder="수정 요청할 내용 (수정 요청할 때 적어 주세요)" value={note[g.id] ?? ''} onChange={(e) => setNote({ ...note, [g.id]: e.target.value })} aria-label={`${g.title} 수정 요청 내용`} />
            <div className="row g8">
              {busy === g.id
                ? <button className="btn f1" disabled>올리는 중…</button>
                : <ConfirmButton className="btn f1" label="승인" confirmLabel="깨사모에 올려요 · 한 번 더" ariaLabel={`${g.title} 승인`} onConfirm={() => { setBusy(g.id); data.approveGyoje(g.id).then((r) => { toast([r.jbchPosted ? '승인했어요 · 깨사모 게시판에도 올라갔어요' : '승인했어요 · 깨사모에는 아직 안 올라갔어요 (아래 "다시 올리기")', data.sheetMessage(r.sheet)].filter(Boolean).join(' · ')); unposted.reload(); unsheeted.reload(); gyoje.reload(); status.reload(); }).catch((e) => toast(e.message)).finally(() => setBusy(null)); }} />}
              <button className="btn grey f1" disabled={busy === g.id || !(note[g.id] ?? '').trim()} onClick={() => run(data.reviseGyoje(g.id, note[g.id]!.trim()), '임원에게 수정 요청을 보냈어요', gyoje.reload, g.id)}>수정 요청</button>
            </div>
          </div>
        ))}
        <span className="tiny muted">승인하면 쓴 사람 이름으로 깨사모 중고등부 게시판에 바로 올라가요. 되돌릴 수 없어서 한 번 더 눌러야 해요.</span>
      </section>

      {/* 이번 주 한 번도 안 읽은 학생 */}
      <section id="inactive" className="card stack g6" tabIndex={-1}>
        <div className="row between"><h2 className="h3">이번 주 아직 안 읽은 학생</h2><span className="small muted">월요일부터 · {u.classId ? `우리 반 ${inactive.data.filter((w) => w.classId === u.classId).length} · ` : ''}전체 {inactive.data.length}명</span></div>
        {state(inactive, inactive.data.length === 0, '모든 학생이 이번 주에 한 번 이상 읽었어요.')}
        {[...inactive.data.filter((w) => w.classId === u.classId), ...inactive.data.filter((w) => w.classId !== u.classId)].map((w) => <div key={w.userid} className="list-row"><span><span className="name">{w.name}</span><span className="name-sub"> · {className(w.classId)}{w.classId === u.classId ? ' · 우리 반' : ''}</span></span></div>)}
        <span className="tiny muted">일요일 저녁 8시에 선생님께 숫자만 알림으로 가요. 이름은 여기서만 보여요.</span>
      </section>

      {/* 학생 현황 */}
      <section className="card">
        <div className="card-head"><h2 className="h3">학생 현황 · 이번 달</h2><span className="tiny muted">{sheetMode ? '출석: 구글 출석부 기준' : '주일 출석은 출석부 연동 후'}</span></div>
        {status.data.sheetWhy && <span className="small danger">출석부를 읽지 못했어요: {status.data.sheetWhy}</span>}
        {myClass && (
          <div className="seg mt8" role="group" aria-label="보기 범위">
            <button aria-pressed={!allClasses} onClick={() => setAllClasses(false)}>우리 반 · {className(myClass)}</button>
            <button aria-pressed={allClasses} onClick={() => setAllClasses(true)}>전체</button>
          </div>
        )}
        {state(status, rows.length === 0, '승인된 학생이 아직 없어요.')}
        <div className="scroll-x">
          <table className="table admin-table">
            {rows.length > 0 && <thead><tr>{(sheetMode ? ['이름 · 분반', '토요교제', '주일', '맥체인', '공부'] : ['이름 · 분반', '토요교제', '맥체인', '공부']).map((h) => <th key={h}>{h}</th>)}</tr></thead>}
            <tbody>
              {shown.map((r) => (
                <tr key={r.who.userid}>
                  <td className="nowrap">
                    {r.missedTwo && <><span title={sheetMode ? '토요교제 또는 주일 2번 연속 불참' : '토요교제 2번 연속 불참'} className="dot" aria-hidden="true" /><span className="sr-only">2번 연속 불참 · </span></>}
                    {r.who.name}{!(myClass && !allClasses) && <span className="muted"> · {className(r.who.classId)}</span>}{!r.joined && <span className="tag ml6">미가입</span>}
                  </td>
                  <td className="nowrap">{r.saturdays}/{r.saturdayTotal}</td>
                  {sheetMode && <td className="nowrap">{r.sundays ?? 0}/{r.sundayTotal ?? 0}</td>}
                  <td className="nowrap">{r.chapters}장</td>
                  <td className="nowrap">{r.hours}시간</td>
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
        <h2 className="h3">이번 달 시상 · 지금 1위</h2>
        <div className="row between small"><span>말씀 랭킹 1위</span><b>{word ? `${className(word.classId)} · ${fmt1(wordScore(word))}점` : '아직 기록 없음'}</b></div>
        <div className="row between small"><span>공부 랭킹 1위</span><b>{study ? `${className(study.classId)} · ${fmt1(studyScore(study))}점` : '아직 기록 없음'}</b></div>
        {tie(classOnly, wordScore) && <span className="small danger">말씀 랭킹 동점: {tie(classOnly, wordScore)}</span>}
        {tie(classOnly, studyScore) && <span className="small danger">공부 랭킹 동점: {tie(classOnly, studyScore)}</span>}
        <span className="tiny muted">다음 달 1일 오전 9시에 자동으로 발표돼요. 전날 밤 선생님께 미리 알려 드려요.</span>
      </section>

      {/* 역할 지정 (최고 관리자) */}
      {isAdmin && (
        <section className="card stack g6">
          <div className="row between"><h2 className="h3">회원과 역할</h2><span className="small muted">{members.data.filter((m) => m.approved).length}명</span></div>
          <input className="input" placeholder="이름 검색" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="이름 검색" />
          {members.data.filter((m) => m.approved && m.name.includes(filter)).map((m) => (
            <button key={m.id} className="list-row row-btn" onClick={() => setEditing(m)}>
              <span className="f1"><b>{m.name}</b>{m.role === 'teacher' || m.role === 'admin' ? ' 선생님' : ''} <span className="muted small">· {m.title || className(m.classId) || '분반 없음'}</span></span>
              <span className="tag">{ROLES.find((r) => r[0] === m.role)?.[1]}</span>
            </button>
          ))}
        </section>
      )}

      <Sheet open={!!editing} onClose={() => setEditing(null)} label="역할 바꾸기">
        {editing && <MemberEditor m={editing} meId={s.user!.id ?? ''} onCancel={() => setEditing(null)} onDone={() => { setEditing(null); members.reload(); }} />}
      </Sheet>
    </main>
  );
}

function MemberEditor({ m, onDone, onCancel, meId }: { m: data.MemberRow; onDone: () => void; onCancel: () => void; meId: string }) {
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
      {!classId && <div className="field"><label htmlFor="mt">직분 (관리용 메모, 앱에는 "선생님"으로만 보여요)</label><input id="mt" className="input" placeholder="예: 자매차장" value={title} onChange={(e) => setTitle(e.target.value)} /></div>}
      {(() => {
        const save = () => data.updateMember(m.id, { role, class_id: classId || null, title: classId ? null : title || null }).then(() => { toast('바꿨어요'); onDone(); }).catch((e) => toast(e.message));
        const big = (role === 'admin' && m.role !== 'admin') || m.id === meId; // 최고 관리자로 올리거나 내 역할을 바꿀 때
        return big
          ? <ConfirmButton className="btn full" label="저장" confirmLabel={m.id === meId ? '내 역할을 바꿔요 · 한 번 더' : `${m.name} 선생님을 최고 관리자로 · 한 번 더`} onConfirm={() => { void save(); }} />
          : <button className="btn full" onClick={() => { void save(); }}>저장</button>;
      })()}
      <button className="btn grey full" onClick={onCancel}>취소</button>
    </>
  );
}
