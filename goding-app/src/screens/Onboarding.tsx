import { useEffect, useState } from 'react';
import * as data from '../api/data';
import { getMe, isMock, SessionExpired } from '../api/jbch';
import { useApp } from '../store/AppStore';
import { Avatar, classList } from '../components/ui';

export function Onboarding() {
  const { s, setUser, signOut, toast } = useApp();
  const u = s.user!;
  const [classId, setClassId] = useState(u.classId ?? '');
  const [kind, setKind] = useState<'student' | 'teacher'>(u.signupKind ?? 'student');
  const [match, setMatch] = useState<{ classId: string | null; kind: string } | null>(null);
  const onRosterAsStaff = !!match && match.kind !== 'student';
  useEffect(() => {
    data.rosterMatch().then((m) => {
      setMatch(m);
      if (m && m.kind !== 'student') setKind('teacher');
      if (m?.classId && !classId) setClassId(m.classId);
    }).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [agree, setAgree] = useState(false);
  const submitted = (!!u.classId || !!u.signupKind) && !u.approved;
  const [push, setPush] = useState(false);
  const [checking, setChecking] = useState(false);
  useEffect(() => { if (submitted) data.pushEnabled().then(setPush).catch(() => setPush(false)); }, [submitted]);
  async function check() {
    if (!s.hash || isMock) return;
    setChecking(true);
    try {
      const me = await getMe(s.hash);
      setUser({ role: (me.role as typeof u.role) ?? 'student', classId: me.class_id ?? null, approved: !!me.approved, title: me.title ?? undefined });
      if (!me.approved) toast('아직 승인 전이에요. 선생님께 말씀드려 보세요');
    } catch (e) { if (e instanceof SessionExpired) signOut(); else toast('확인하지 못했어요. 인터넷 연결을 확인해 주세요'); }
    setChecking(false);
  }
  async function turnOnPush() {
    try { await data.enablePush(); setPush(true); toast('승인되면 알림으로 알려 드릴게요'); }
    catch (e) { toast(e instanceof Error ? e.message : '알림을 켜지 못했어요'); }
  }

  if (submitted) {
    return (
      <main className="page" style={{ minHeight: '100vh', justifyContent: 'center' }}>
        <div className="card stack" style={{ alignItems: 'center', textAlign: 'center', padding: 28 }}>
          <Avatar name={u.username} src={u.avatar} size={72} />
          <h1 className="title">선생님 승인을 기다리고 있어요</h1>
          <p className="muted small" style={{ margin: 0 }}>
            {u.username} · {u.signupKind === 'teacher' ? '선생님' : classList().find((c) => c.id === u.classId)?.name}<br />
            {push ? '선생님이 승인하면 알림으로 알려 드릴게요.' : '알림을 켜 두면 승인됐을 때 바로 알려 드려요.'}
          </p>
          {!isMock && !push && data.pushSupported() && <button className="btn" onClick={turnOnPush}>승인 알림 받기</button>}
          {!isMock && <button className="btn soft" disabled={checking} onClick={check}>{checking ? '확인하는 중…' : '승인됐는지 확인'}</button>}
          {isMock && <button className="btn" onClick={() => setUser({ approved: true })}>개발 모드: 바로 승인</button>}
          <button className="btn soft sm" onClick={() => setUser({ classId: null, signupKind: null })}>다시 고르기</button>
        </div>
      </main>
    );
  }

  return (
    <main className="page">
      <div>
        <div className="eyebrow">처음 오셨네요</div>
        <h1 className="display">{u.username}님, 반가워요</h1>
        <p className="muted small" style={{ margin: '6px 0 0' }}>{u.churchname}교회 · {u.sex}{u.birth ? ` · 생일 ${Number(u.birth.slice(5, 7))}월 ${Number(u.birth.slice(8))}일` : ''} (깨사모 정보)</p>
      </div>

      <section className="card stack">
        <h3 style={{ margin: 0, fontSize: 15 }}>어떤 분이세요?</h3>
        <div className="seg" role="group" aria-label="가입 구분">
          <button aria-pressed={kind === 'student'} disabled={onRosterAsStaff} onClick={() => { setKind('student'); setClassId(''); }}>학생</button>
          <button aria-pressed={kind === 'teacher'} onClick={() => { setKind('teacher'); setClassId(match?.classId ?? ''); }}>선생님</button>
        </div>
        {match && (
          <div className="small" style={{ background: 'var(--accent-soft)', color: 'var(--accent)', borderRadius: 12, padding: '10px 12px' }}>
            {match.kind === 'student' ? '2027 분반 편성표에서 찾았어요. 맞으면 그대로 요청하세요.' : '선생님 명단에서 찾았어요. 승인되면 선생님으로 바로 지정돼요.'}
          </div>
        )}
        {kind === 'student' && (
          <>
            <h3 style={{ margin: '4px 0 0', fontSize: 15 }}>내 분반을 골라 주세요</h3>
            <div className="grid2">
              {(s.classes.length ? s.classes : classList()).filter((c) => c.name.includes(u.sex)).map((c) => (
                <button key={c.id} className="chip" aria-pressed={classId === c.id} onClick={() => setClassId(c.id)} style={{ padding: '12px', borderRadius: 14, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 2, whiteSpace: 'normal', textAlign: 'left', background: classId === c.id ? undefined : 'var(--sunk)' }}>
                  <span style={{ fontWeight: 600 }}>{c.name}</span>
                  {c.teacher && <span className="tiny" style={{ opacity: .75 }}>{c.teacher} 선생님</span>}
                </button>
              ))}
            </div>
            <p className="tiny muted" style={{ margin: 0 }}>깨사모 성별({u.sex})에 맞는 분반만 보여요.</p>
          </>
        )}
        {kind === 'teacher' && !onRosterAsStaff && (
          <>
            <h3 style={{ margin: '4px 0 0', fontSize: 15 }}>담당 분반이 있다면 골라 주세요</h3>
            <div className="grid2">
              {(s.classes.length ? s.classes : classList()).map((c) => (
                <button key={c.id} className="chip" aria-pressed={classId === c.id} onClick={() => setClassId(classId === c.id ? '' : c.id)} style={{ padding: '12px', borderRadius: 14, whiteSpace: 'normal', textAlign: 'left', background: classId === c.id ? undefined : 'var(--sunk)' }}>{c.name}</button>
              ))}
            </div>
            <p className="tiny muted" style={{ margin: 0 }}>분반이 없으면 고르지 않아도 돼요. 주임 선생님이 확인한 뒤 선생님으로 지정해 드려요.</p>
          </>
        )}
        {onRosterAsStaff && <p className="tiny muted" style={{ margin: 0 }}>{match!.classId ? '담당 분반은 명단 그대로 들어가요.' : '담당 분반 없이 선생님으로 들어가요.'}</p>}
      </section>

      <section className="card stack">
        <h3 style={{ margin: 0, fontSize: 15 }}>이 앱에서 쓰는 정보</h3>
        <ul className="small muted" style={{ margin: 0, paddingLeft: 18 }}>
          <li>깨사모의 이름, 성별, 교회, 생일(월·일)과 프로필 사진</li>
          <li>성경 읽기, 공부 시간, 토요교제 참석 기록 (선생님이 함께 봐요)</li>
          <li>앱에 쓴 글과 댓글 (고등부 전체가 봐요)</li>
        </ul>
        <label className="check small"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /> 위 내용에 동의해요</label>
      </section>

      <button className="btn full" disabled={!agree || (kind === 'student' && !classId)} onClick={async () => {
        const cls = kind === 'teacher' ? (classId || null) : classId;
        try { await data.submitSignup(kind, cls); } catch (e) { toast(e instanceof Error ? e.message : '요청하지 못했어요'); return; }
        setUser({ classId: cls, signupKind: kind });
      }}>{kind === 'teacher' ? '주임 선생님께 가입 승인 요청' : '선생님께 가입 승인 요청'}</button>
      <button className="btn soft sm" style={{ alignSelf: 'center' }} onClick={signOut}>다른 아이디로 로그인</button>
    </main>
  );
}
