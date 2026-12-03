import { useEffect, useRef, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { useTabNav } from './lib/nav';
import type { Role } from './api/types';
import { getMe, isMock, SessionExpired } from './api/jbch';
import * as data from './api/data';
import { kstKey, STUDY_BLOCK_SEC, STUDY_BREAK_SEC, studySecAt, useApp } from './store/AppStore';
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
import { Notifications } from './screens/Notifications';

const TABS = [
  { to: '/', icon: 'home', label: '홈' },
  { to: '/bible', icon: 'book', label: '성경' },
  { to: '/study', icon: 'timer', label: '공부' },
  { to: '/board', icon: 'chat', label: '게시판' },
  { to: '/more', icon: 'more', label: '더보기' },
];

function TabBar() {
  const loc = useLocation();
  const go = useTabNav();
  if (loc.pathname.startsWith('/read/') || loc.pathname === '/gyoje/write') return null;
  // The tab of the screen you are on: sub-screens like /more/badges highlight 더보기.
  const current = TABS.find((t) => (t.to === '/' ? loc.pathname === '/' : loc.pathname === t.to || loc.pathname.startsWith(`${t.to}/`)))?.to
    ?? (loc.pathname === '/notifications' ? '/' : '');
  return (
    <nav className="tabbar" aria-label="메뉴">
      <div className="in">
        {TABS.map((t) => (
          <a key={t.to} href={`#${t.to}`} aria-current={current === t.to ? 'page' : undefined} onClick={(e) => { e.preventDefault(); go(t.to); }}>
            <Icon name={t.icon} /><span>{t.label}</span>
          </a>
        ))}
      </div>
    </nav>
  );
}

/** New screens open at the top; going back restores the old position (the browser does that on POP). */
function ScrollToTop() {
  const { pathname } = useLocation();
  const type = useNavigationType();
  useEffect(() => { if (type !== 'POP') window.scrollTo(0, 0); }, [pathname, type]);
  return null;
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
  const { s, setUser, signOut, applyRecords, setClasses } = useApp();
  const signedIn = !!s.hash && !isMock;
  useEffect(() => {
    if (!signedIn) return;
    const sync = () => getMe(s.hash!).then((me) => setUser({
      username: me.username, sex: me.sex, avatar: me.avatar, birth: me.birth,
      role: (me.role as Role) ?? 'student', classId: me.class_id ?? null, approved: !!me.approved, title: me.title ?? undefined, signupKind: me.signup_kind ?? null,
    })).then(() => Promise.all([
      data.listClasses().then(setClasses),
      data.loadMyRecords().then((r) => r && applyRecords(r)),
    ])).catch((e) => { if (e instanceof SessionExpired) signOut(); /* offline or server hiccup: keep the user signed in */ });
    sync();
    const onVis = () => document.visibilityState === 'visible' && sync();
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [signedIn, s.hash, setUser, signOut, applyRecords, setClasses]);
}

/** Sends saves that were made offline as soon as the connection is back, and when the app comes to the front. */
function useQueueFlush() {
  const { s } = useApp();
  const signedIn = !!s.hash && !isMock;
  useEffect(() => {
    if (!signedIn) return;
    const go = () => { void data.flushQueue(); };
    go();
    const id = window.setInterval(go, 30000);
    const onVis = () => document.visibilityState === 'visible' && go();
    window.addEventListener('online', go);
    document.addEventListener('visibilitychange', onVis);
    return () => { window.clearInterval(id); window.removeEventListener('online', go); document.removeEventListener('visibilitychange', onVis); };
  }, [signedIn]);
}

function OfflineBar() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true); const off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  if (online) return null;
  return (
    <div role="status" style={{ position: 'sticky', top: 0, zIndex: 30, background: 'var(--inv)', color: 'var(--inv-fg)', fontSize: 13, padding: '8px 16px', textAlign: 'center' }}>
      인터넷이 연결되지 않았어요. 읽은 기록은 연결되면 자동으로 저장돼요.
    </div>
  );
}

/** Keeps the study timer honest. Time keeps counting while the screen is off, but only until the hour is full:
 * then the timer stops and a Bible break is required before the next hour. Checked on every screen. */
function useStudyGuard() {
  const { s, completeBlock, rollDay, markGoalToast, markSuggested, toast } = useApp();
  const st = useRef(s.study);
  st.current = s.study;
  useEffect(() => {
    const check = () => {
      if (st.current.todayKey !== kstKey(Date.now())) { rollDay(); return; }
      const goal = st.current.goalSec;
      if (goal && st.current.goalToastDay !== st.current.todayKey && studySecAt(st.current, Date.now()) >= goal) {
        markGoalToast(st.current.todayKey);
        toast('오늘 공부 목표를 달성했어요! 보너스 점수가 들어가요');
      }
      const { runningSince, blockStart } = st.current;
      const run = runningSince ? blockStart + (Date.now() - runningSince) / 1000 : 0;
      if (runningSince && run >= STUDY_BLOCK_SEC) {
        completeBlock();
        toast('3시간 연속 공부 완료! 성경을 읽고 쉬는 시간을 가져요');
      } else if (runningSince && Math.floor(run / STUDY_BREAK_SEC) > (st.current.suggested ?? 0)) {
        markSuggested(Math.floor(run / STUDY_BREAK_SEC));
        toast('1시간 넘게 공부했어요. 쉬는 시간에 성경 한 장 어때요?');
      }
    };
    check();
    const id = window.setInterval(check, 15000);
    const onVis = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onVis);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', onVis); };
  }, [completeBlock, rollDay, markGoalToast, markSuggested, toast]);
}

/** After a study break the student reads the Bible; this bar brings them back to the next hour. */
function ResumeBar() {
  const { s, resumeStudy, dismissResume } = useApp();
  const nav = useNavigate();
  const loc = useLocation();
  const due = !!s.study.breakDue;
  if ((!due && !s.study.resumePending) || loc.pathname === '/study') return null;
  return (
    <div style={{ position: 'fixed', left: 0, right: 0, bottom: 'calc(env(safe-area-inset-bottom, 0px) + 76px)', zIndex: 25, padding: '0 16px' }}>
      <div className="row" style={{ maxWidth: 448, margin: '0 auto', background: 'var(--inv)', color: 'var(--inv-fg)', borderRadius: 16, padding: '10px 10px 10px 16px', gap: 8 }}>
        {due ? (
          <>
            <span className="small" style={{ flex: 1 }}>3시간 연속 공부 완료! 성경을 읽고 쉬어요.</span>
            <button className="btn sm" onClick={() => nav('/study')}>쉬는 시간 열기</button>
          </>
        ) : (
          <>
            <span className="small" style={{ flex: 1 }}>쉬는 시간 끝! 공부를 이어 할까요?</span>
            <button className="btn sm" onClick={() => { resumeStudy(); nav('/study'); }}>공부 이어 하기</button>
            <button className="btn sm grey" onClick={dismissResume} aria-label="닫기">나중에</button>
          </>
        )}
      </div>
    </div>
  );
}

export function App() {
  const { s, toastMsg } = useApp();
  const u = s.user;
  useProfileSync();
  useStudyGuard();
  useQueueFlush();

  let body;
  if (!s.hash || !u) body = <Login />;
  else if (!u.approved || (!u.classId && !u.title && u.role !== 'teacher' && u.role !== 'admin')) body = <Onboarding />;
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
        <Route path="/notifications" element={<Notifications />} />
        <Route path="/more/officer" element={u.role === 'student' ? <Navigate to="/more" /> : <OfficerBoard />} />
        <Route path="/more/admin" element={u.role === 'teacher' || u.role === 'admin' ? <Admin /> : <Navigate to="/more" />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
    );
  }

  return (
    <>
      <DemoBar />
      <OfflineBar />
      <ScrollToTop />
      <div className="shell">
        {body}
      </div>
      {s.hash && u?.approved && <TabBar />}
      {s.hash && u?.approved && <ResumeBar />}
      {toastMsg && <div key={toastMsg} className="toast" role="status">{toastMsg}</div>}
    </>
  );
}
