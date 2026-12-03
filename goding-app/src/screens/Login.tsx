import { useState, type FormEvent } from 'react';
import * as jbch from '../api/jbch';
import type { AppUser } from '../api/types';
import { useApp } from '../store/AppStore';

export function Login() {
  const { signIn } = useApp();
  const [id, setId] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      const hash = await jbch.login(id.trim(), pw);
      const me = await jbch.getMe(hash);
      signIn(hash, {
        id: me.id, userid: me.userid, username: me.username, sex: me.sex, chid: me.chid, churchname: me.churchname, birth: me.birth, avatar: me.avatar,
        role: (me.role as AppUser['role']) ?? 'student', classId: me.class_id ?? null, approved: me.approved ?? false, title: me.title ?? undefined, signupKind: me.signup_kind ?? null,
      });
    } catch (x) {
      setErr(x instanceof Error ? x.message : '로그인하지 못했어요.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page" style={{ minHeight: '100vh', justifyContent: 'center', paddingBottom: 40 }}>
      <div style={{ padding: '0 6px' }}>
        <div className="small muted">일산교회 고등부</div>
        <h1 className="display" style={{ fontSize: 28, marginTop: 6 }}>깨사모 아이디로<br />로그인해 주세요</h1>
        <p className="small muted" style={{ margin: '10px 0 0' }}>아이디가 없으면 분반 선생님께 가입을 도와 달라고 말해 주세요.</p>
      </div>
      <form className="card stack" onSubmit={submit} style={{ marginTop: 8 }}>
        <div className="field">
          <label htmlFor="uid">깨사모 아이디</label>
          <input id="uid" name="username" className="input" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={id} onChange={(e) => setId(e.target.value)} required />
        </div>
        <div className="field">
          <label htmlFor="pw">비밀번호</label>
          <input id="pw" name="password" className="input" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} required />
        </div>
        {err && <div className="small" style={{ color: 'var(--danger)' }} role="alert">{err}</div>}
        <button className="btn full" disabled={busy}>{busy ? '확인 중…' : '로그인'}</button>
        {jbch.isMock && <div className="tiny muted">개발 모드: 아무 아이디와 비밀번호로 들어갈 수 있어요.</div>}
        <div className="tiny muted">비밀번호는 깨사모 확인에만 쓰고 저장하지 않아요.</div>
      </form>
    </main>
  );
}
