import { useEffect, useRef, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { useTabNav } from './lib/nav';
import type { Role } from './api/types';
import { getMe, isMock, SessionExpired } from './api/jbch';
import * as jbchApi from './api/jbch';
import { supabase } from './api/supabase';
import * as data from './api/data';
import { kstKey, STUDY_BLOCK_SEC, STUDY_BREAK_SEC, studySecAt, useApp } from './store/AppStore';
import { Icon } from './components/Icon';
import { Login } from './screens/Login';
import { Onboarding } from './screens/Onboarding';
import { Home } from './screens/Home';
import { Bible } from './screens/Bible';
import { Reader } from './screens/Reader';
import { BibleSearch } from './screens/BibleSearch';
import { BibleBooks } from './screens/BibleBooks';
import { BibleDic } from './screens/BibleDic';
import { Study } from './screens/Study';
import { Board } from './screens/Board';
import { More } from './screens/More';
import { Badges } from './screens/Badges';
import { AppName } from './screens/AppName';
import { Suggest } from './screens/Suggest';
import { Calendar } from './screens/Calendar';
import { OfficerBoard } from './screens/OfficerBoard';
import { TeacherBoard } from './screens/TeacherBoard';
import { WhoGame } from './screens/WhoGame';
import { QnaGame } from './screens/QnaGame';
import { Admin } from './screens/Admin';
import { Attendance } from './screens/Attendance';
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
  if (loc.pathname.startsWith('/read/') || /^\/bible\/\d+\/\d+$/.test(loc.pathname) || loc.pathname === '/gyoje/write') return null;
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
      <label className="ml-auto">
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
    ])).catch((e) => { if (e instanceof SessionExpired) { try { sessionStorage.setItem('login:notice', e.message); } catch { /* 저장 안 됨 */ } signOut(); } /* offline or server hiccup: keep the user signed in */ });
    sync();
    // 세션 갱신이 실패해서 로그인이 풀리면, 화면마다 "권한 없음" 오류가 나는 대신 로그인 화면으로 보내요
    const { data: sub } = supabase?.auth.onAuthStateChange((ev) => {
      if (ev === 'SIGNED_OUT' && !jbchApi.loggingOut) { try { sessionStorage.setItem('login:notice', '로그인이 풀렸어요. 다시 로그인해 주세요.'); } catch { /* 저장 안 됨 */ } signOut(); }
    }) ?? { data: null };
    const onVis = () => document.visibilityState === 'visible' && sync();
    document.addEventListener('visibilitychange', onVis);
    return () => { document.removeEventListener('visibilitychange', onVis); sub?.subscription.unsubscribe(); };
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
    <div role="status" className="offline-bar">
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
        toast('3시간 연속 공부 완료! 성경을 읽고 쉬어요');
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

const FOCUS_ALIVE = 'focus-alive';
const FOCUS_RESUME_MS = 30 * 60e3; // 30분 안에 돌아오면 이어서 세고, 더 오래면 멈춘 채로 둬요
const aliveAt = () => { try { return Number(localStorage.getItem(FOCUS_ALIVE)) || 0; } catch { return 0; } };

/** 집중 모드. 웹앱은 다른 앱을 막을 수 없어서, 대신 공부 중에 화면이 꺼지지 않게 잡아 두고
 * 다른 앱으로 가면(또는 화면을 끄면) 그 순간 타이머를 멈춰요. 그 시간은 공부 시간에 안 들어가요. */
function useFocusMode() {
  const { s, pauseStudy, focusBack, toast } = useApp();
  const st = useRef(s.study);
  st.current = s.study;
  const focus = !!s.study.focus;
  const running = !!s.study.runningSince;

  // 화면 꺼짐 막기 (지원하는 휴대폰만). 앱이 다시 보이면 다시 잡아요: 앱을 떠나면 휴대폰이 놓아 버려요.
  useEffect(() => {
    const wl = (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock;
    if (!focus || !running || !wl) return;
    let lock: { release(): Promise<void> } | null = null; let done = false;
    const grab = () => {
      if (document.visibilityState !== 'visible') return;
      wl.request('screen').then((l) => { if (done) void l.release(); else lock = l; }).catch(() => undefined);
    };
    grab();
    document.addEventListener('visibilitychange', grab);
    return () => { done = true; document.removeEventListener('visibilitychange', grab); void lock?.release().catch(() => undefined); };
  }, [focus, running]);

  useEffect(() => {
    if (!focus) return;
    const beat = () => { if (document.visibilityState === 'visible') try { localStorage.setItem(FOCUS_ALIVE, String(Date.now())); } catch { /* 저장 안 됨 */ } };
    const back = () => {
      const cur = st.current, now = Date.now(), alive = aliveAt();
      // 떠날 때 멈추지 못했으면 (앱이 바로 잠들었거나 꺼졌으면) 마지막으로 보이던 때 떠난 걸로 봐요.
      let awayAt = cur.awayAt;
      if (awayAt === undefined && cur.runningSince && alive && now - alive > 10e3) { awayAt = Math.max(alive, cur.runningSince); pauseStudy(awayAt, true); }
      beat();
      if (awayAt === undefined) return;
      const min = Math.round((now - awayAt) / 60e3);
      const resume = now - awayAt <= FOCUS_RESUME_MS && !cur.breakDue;
      focusBack(resume);
      toast(resume
        ? `${min ? `다른 앱에 ${min}분 다녀왔어요` : '잠깐 다른 앱에 다녀왔어요'}. 그 시간은 빼고 이어서 셀게요`
        : '다른 앱에 오래 있어서 공부를 멈췄어요. 이어 하려면 공부 시작을 눌러요');
    };
    const onVis = () => {
      if (document.visibilityState === 'hidden') { if (st.current.runningSince) pauseStudy(Date.now(), true); }
      else back();
    };
    back(); // 앱을 새로 켰을 때도 확인
    const id = window.setInterval(beat, 2000);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', onVis);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', onVis); window.removeEventListener('pagehide', onVis); };
  }, [focus, pauseStudy, focusBack, toast]);
}

/** After a study break the student reads the Bible; this bar brings them back to the next hour. */
function ResumeBar() {
  const { s, resumeStudy, dismissResume } = useApp();
  const nav = useNavigate();
  const loc = useLocation();
  const due = !!s.study.breakDue;
  if ((!due && !s.study.resumePending) || loc.pathname === '/study') return null;
  return (
    <div className="resume-wrap">
      <div className="row resume-bar">
        {due ? (
          <>
            <span className="small f1">3시간 연속 공부 완료! 성경을 읽고 쉬어요.</span>
            <button className="btn sm" onClick={() => nav('/study')}>쉬는 시간 열기</button>
          </>
        ) : (
          <>
            <span className="small f1">쉬는 시간 끝! 공부를 이어 할까요?</span>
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
  useFocusMode();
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
        <Route path="/bible/search" element={<BibleSearch />} />
        <Route path="/bible/books" element={<BibleBooks />} />
        <Route path="/bible/dic" element={<BibleDic />} />
        <Route path="/bible/:book/:ch" element={<Reader />} />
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
        <Route path="/more/teacher" element={u.role === 'teacher' || u.role === 'admin' ? <TeacherBoard /> : <Navigate to="/more" />} />
        <Route path="/more/teacher/qna" element={u.role === 'teacher' || u.role === 'admin' ? <QnaGame /> : <Navigate to="/more" />} />
        <Route path="/more/teacher/who" element={u.role === 'teacher' || u.role === 'admin' ? <WhoGame /> : <Navigate to="/more" />} />
        <Route path="/more/admin" element={u.role === 'teacher' || u.role === 'admin' ? <Admin /> : <Navigate to="/more" />} />
        <Route path="/more/attendance" element={u.role === 'teacher' || u.role === 'admin' ? <Attendance /> : <Navigate to="/more" />} />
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
