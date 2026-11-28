import { useEffect } from 'react';
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import type { Role } from './api/types';
import { getMe, isMock, SessionExpired } from './api/jbch';
import { useApp } from './store/AppStore';
import { Icon } from './components/Icon';
import { Login } from './screens/Login';
import { Onboarding } from './screens/Onboarding';
import { Home } from './screens/Home';
import { Bible } from './screens/Bible';
import { Reader } from './screens/Reader';
import { Study } from './screens/Study';
import { Board } from './screens/Board';
import { More } from './screens/More';
import { Badges } from './screens/Badges';
import { AppName } from './screens/AppName';
import { Suggest } from './screens/Suggest';
import { Calendar } from './screens/Calendar';
import { OfficerBoard } from './screens/OfficerBoard';
import { Admin } from './screens/Admin';
import { GyojeWrite } from './screens/GyojeWrite';

const TABS = [
  { to: '/', icon: 'home', label: '홈' },
  { to: '/bible', icon: 'book', label: '성경' },
  { to: '/study', icon: 'timer', label: '공부' },
  { to: '/board', icon: 'chat', label: '게시판' },
  { to: '/more', icon: 'more', label: '더보기' },
];

function TabBar() {
  const loc = useLocation();
  if (loc.pathname.startsWith('/read/') || loc.pathname === '/gyoje/write') return null;
  return (
    <nav className="tabbar" aria-label="메뉴">
      <div className="in">
        {TABS.map((t) => (
          <NavLink key={t.to} to={t.to} end={t.to === '/'}>
            <Icon name={t.icon} /><span>{t.label}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  );
}

function DemoBar() {
  const { s, demoRole } = useApp();
  if (!isMock || !s.user) return null;
  return (
    <div className="demo-bar">
      <b>개발 모드</b><span>예시 데이터</span>
      <label style={{ marginLeft: 'auto' }}>
        <span className="sr">역할 </span>
        <select value={s.user.role} onChange={(e) => demoRole(e.target.value as Role)} aria-label="보기 역할">
          <option value="student">학생</option>
          <option value="officer">임원</option>
          <option value="teacher">교사</option>
          <option value="admin">주임</option>
        </select>
      </label>
    </div>
  );
}

/** Refresh my profile from the server on start and when the app comes back to the foreground,
 * so approval or role changes made by a teacher show up without logging in again. */
function useProfileSync() {
  const { s, setUser, signOut } = useApp();
  const signedIn = !!s.hash && !isMock;
  useEffect(() => {
    if (!signedIn) return;
    const sync = () => getMe(s.hash!).then((me) => setUser({
      username: me.username, sex: me.sex, avatar: me.avatar, birth: me.birth,
      role: (me.role as Role) ?? 'student', classId: me.class_id ?? null, approved: !!me.approved, title: me.title ?? undefined,
    })).catch((e) => { if (e instanceof SessionExpired) signOut(); /* offline or server hiccup: keep the user signed in */ });
    sync();
    const onVis = () => document.visibilityState === 'visible' && sync();
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [signedIn, s.hash, setUser, signOut]);
}

export function App() {
  const { s, toastMsg } = useApp();
  const u = s.user;
  useProfileSync();

  let body;
  if (!s.hash || !u) body = <Login />;
  else if (!u.approved || (!u.classId && !u.title)) body = <Onboarding />;
  else {
    body = (
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/bible" element={<Bible />} />
        <Route path="/read/:idx" element={<Reader />} />
        <Route path="/study" element={<Study />} />
        <Route path="/board" element={<Board />} />
        <Route path="/gyoje/write" element={<GyojeWrite />} />
        <Route path="/more" element={<More />} />
        <Route path="/more/badges" element={<Badges />} />
        <Route path="/more/name" element={<AppName />} />
        <Route path="/more/suggest" element={<Suggest />} />
        <Route path="/more/calendar" element={<Calendar />} />
        <Route path="/more/officer" element={u.role === 'student' ? <Navigate to="/more" /> : <OfficerBoard />} />
        <Route path="/more/admin" element={u.role === 'teacher' || u.role === 'admin' ? <Admin /> : <Navigate to="/more" />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
    );
  }

  return (
    <>
      <DemoBar />
      <div className="shell">
        {body}
      </div>
      {s.hash && u?.approved && <TabBar />}
      {toastMsg && <div className="toast" role="status">{toastMsg}</div>}
    </>
  );
}
