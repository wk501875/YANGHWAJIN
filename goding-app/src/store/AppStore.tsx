// App state. For now it lives in the browser (localStorage) so the app is usable end to end;
// the server phase replaces these mutations with API calls without changing the screens.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AppUser, Person, Role } from '../api/types';
import { logout } from '../api/jbch';
import * as data from '../api/data';
import type { ClassGroup } from '../api/types';
import { setClassList } from '../components/ui';
import { dateKey } from '../lib/mccheyne';

export const STUDY_BREAK_SEC = 60 * 60; // 1시간마다 쉬는 시간을 권해요 (타이머는 멈추지 않아요)
export const STUDY_REST_RESET_SEC = 30 * 60; // 이만큼 쉬고 다시 시작하면 연속 시간을 새로 세요
export const STUDY_BLOCK_SEC = 3 * 60 * 60; // 한 번에 이어서 세는 최대 시간. 화면이 꺼진 채 방치돼도 이 이상은 세지 않아요
export const STUDY_DAILY_CAP_SEC = 12 * 60 * 60;

interface State {
  hash: string | null;
  user: AppUser | null;
  readDone: Record<string, number[]>; // dateKey → done chapter indexes (0..3)
  startedOn: string | null; // first day this user used the app (밀린 읽기 counts from here)
  readerSize: number; // 성경 글자 크기 px
  classes: ClassGroup[];
  installDismissed: boolean;
  streakBase: number; // days before the first local record
  sharedOn: Record<string, true>;
  highlights: Record<string, 'yellow' | 'mint' | 'blue'>;
  study: { todayKey: string; todaySec: number; runningSince: number | null; blockStart: number; breaks: number; totalHours: number; resumePending?: boolean; breakDue?: boolean; breaksToday?: number; goalSec?: number; goalToastDay?: string; suggested?: number; focus?: boolean; awayAt?: number; pausedAt?: number };
  exams: Array<{ start: string; end: string }>;
}

const KEY = 'goding-app/v1';
// Study days are Korean-time days, like the server's, so a phone in another time zone still rolls over at the right moment.
const KST = 9 * 3600e3;
export const kstKey = (t: number) => new Date(t + KST).toISOString().slice(0, 10);
const startOfDay = (t: number) => Math.floor((t + KST) / 86400e3) * 86400e3 - KST;
const today = () => kstKey(Date.now());
const addHours = (total: number, sec: number) => Math.round((total + sec / 3600) * 10) / 10;

/** Study seconds for today including a running timer (never past the end of the current hour). */
export function studySecAt(st: State['study'], now: number): number {
  const run = st.runningSince ? Math.min(Math.max(0, now - st.runningSince) / 1000, Math.max(0, STUDY_BLOCK_SEC - st.blockStart)) : 0;
  return Math.min(STUDY_DAILY_CAP_SEC, st.todaySec + run);
}

/** A new day began (the app was open or the timer ran past midnight): close yesterday at 00:00 and start today at 0.
 * A running timer is split at midnight so yesterday's part is not credited to today. */
export function rolledStudy(st: State['study'], now: number): State['study'] {
  const key = kstKey(now);
  if (st.todayKey === key) return st;
  const next = { ...st, todayKey: key, todaySec: 0, breaksToday: 0 };
  // 타이머가 꺼진 채 날이 바뀌면 "연속" 시간과 쉬는 시간 대기도 새로 시작해요
  if (!st.runningSince) return { ...next, blockStart: 0, breakDue: false, resumePending: false };
  const mid = startOfDay(now);
  const prevAdd = Math.min(Math.max(0, mid - st.runningSince) / 1000, Math.max(0, STUDY_BLOCK_SEC - st.blockStart));
  // Saving is idempotent (the queue keeps the latest value per day), so running inside a state updater is safe.
  void data.saveStudyDay(st.todayKey, Math.min(STUDY_DAILY_CAP_SEC, st.todaySec + prevAdd), st.breaksToday ?? 0, null, st.goalSec);
  return { ...next, runningSince: Math.max(mid, st.runningSince), blockStart: Math.min(STUDY_BLOCK_SEC, st.blockStart + prevAdd), totalHours: addHours(st.totalHours, prevAdd) };
}

function initial(): State {
  return {
    hash: null,
    user: null,
    readDone: {},
    startedOn: null,
    readerSize: 18,
    classes: [],
    installDismissed: false,
    streakBase: 0,
    sharedOn: {},
    highlights: {},
    study: { todayKey: today(), todaySec: 0, runningSince: null, blockStart: 0, breaks: 0, totalHours: 0 },
    exams: [],
  };
}

function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return initial();
    return { ...initial(), ...JSON.parse(raw) };
  } catch {
    return initial();
  }
}

export function personOf(u: AppUser): Person {
  return { userid: u.id ?? u.userid, name: u.username, classId: u.classId ?? '', role: u.role, title: u.title };
}

function useStoreValue() {
  const [s, setS] = useState<State>(load);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimer = useRef<number>();

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage blocked: keep in memory */ }
  }, [s]);

  // Mirror the study timer to the server whenever it starts, stops or counts a break.
  const studySig = `${s.study.runningSince ?? 0}|${Math.round(s.study.todaySec)}|${s.study.breaksToday ?? 0}|${s.study.goalSec ?? 0}`;
  useEffect(() => {
    if (!s.hash || !s.user?.approved) return;
    void data.saveStudyDay(s.study.todayKey, s.study.todaySec, s.study.breaksToday ?? 0, s.study.runningSince, s.study.goalSec);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studySig]);

  // While the timer runs, save the time counted so far every 5 minutes (and when the app goes to the background),
  // so rankings stay current and little is lost if the phone's data is cleared. The server only accepts real elapsed time.
  const stRef = useRef(s.study);
  stRef.current = s.study;
  useEffect(() => {
    if (!s.hash || !s.user?.approved || !s.study.runningSince) return;
    const beat = () => {
      const st = stRef.current;
      if (!st.runningSince || st.todayKey !== today()) return;
      void data.saveStudyDay(st.todayKey, studySecAt(st, Date.now()), st.breaksToday ?? 0, st.runningSince, st.goalSec);
    };
    const id = window.setInterval(beat, 5 * 60 * 1000);
    const onVis = () => document.visibilityState === 'hidden' && beat();
    document.addEventListener('visibilitychange', onVis);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', onVis); };
  }, [s.hash, s.user?.approved, s.study.runningSince]);

  // Class names for every screen.
  useEffect(() => { setClassList(s.classes); }, [s.classes]);

  // Roll the study day over at midnight (on start; the guard in App.tsx checks again while the app stays open).
  useEffect(() => {
    if (s.study.todayKey !== today()) setS((p) => ({ ...p, study: rolledStudy(p.study, Date.now()) }));
  }, [s.study.todayKey]);

  const toast = useCallback((m: string) => {
    setToastMsg(m);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastMsg(null), 3500);
  }, []);

  const update = useCallback((f: (p: State) => Partial<State>) => setS((p) => ({ ...p, ...f(p) })), []);

  const actions = useMemo(() => ({
    signIn(hash: string, user: AppUser) { update((p) => ({ hash, user, startedOn: p.startedOn ?? today() })); },
    signOut() { void logout(); setS(initial()); },
    setUser(patch: Partial<AppUser>) { update((p) => ({ user: p.user ? { ...p.user, ...patch } : p.user })); },
    demoRole(role: Role) {
      const titles: Partial<Record<Role, Partial<AppUser>>> = {
        student: { username: '한서준', classId: 'g1mB', title: undefined },
        officer: { username: '윤하은', classId: 'g2fA', title: undefined, sex: '자매' },
        teacher: { username: '박지훈', classId: 'g1mB', title: undefined, sex: '형제' },
        admin: { username: '주임', classId: null, title: '주임' },
      };
      update((p) => ({ user: p.user ? { ...p.user, role, ...titles[role] } : p.user }));
    },

    markRead(idx: number, day?: string) {
      if ((day ?? today()) > today()) return; // 아직 안 온 날은 표시하지 않아요
      update((p) => {
        const k = day ?? today();
        const done = new Set(p.readDone[k] ?? []);
        done.add(idx);
        void data.saveRead(k, idx);
        return { readDone: { ...p.readDone, [k]: [...done].sort() } };
      });
    },
    unmarkRead(idx: number, day?: string) {
      update((p) => {
        const k = day ?? today();
        void data.saveUnread(k, idx);
        return { readDone: { ...p.readDone, [k]: (p.readDone[k] ?? []).filter((x) => x !== idx) } };
      });
    },
    share() {
      let first = false;
      update((p) => { first = !p.sharedOn[today()]; return { sharedOn: { ...p.sharedOn, [today()]: true } }; });
      void data.saveShare(today());
      return first;
    },
    highlight(code: string, color: 'yellow' | 'mint' | 'blue' | null) {
      update((p) => {
        const h = { ...p.highlights };
        if (color) h[code] = color; else delete h[code];
        void data.saveHighlight(code, color);
        return { highlights: h };
      });
    },

    /** Not while a break is due: the Bible button after each hour is what lets the next hour begin. */
    startStudy() {
      update((p) => {
        const st = rolledStudy(p.study, Date.now());
        if (st.breakDue) return st === p.study ? {} : { study: st };
        // 30분 넘게 쉬었다가 다시 시작하면 "연속" 시간은 0부터 세요
        const rested = st.pausedAt !== undefined && Date.now() - st.pausedAt >= STUDY_REST_RESET_SEC * 1000;
        return { study: { ...st, runningSince: Date.now(), resumePending: false, pausedAt: undefined, blockStart: rested ? 0 : st.blockStart || 0 } };
      });
    },
    /** Stop the timer. Time counts up to `at` (default now) but never past the end of the current hour,
     * so a phone left running while the screen is off is credited for at most the rest of that hour. */
    pauseStudy(at?: number, away?: boolean) {
      update((p) => {
        const st = rolledStudy(p.study, Date.now());
        if (!st.runningSince) return st === p.study ? {} : { study: st };
        const end = Math.max(st.runningSince, at ?? Date.now());
        const add = Math.min((end - st.runningSince) / 1000, Math.max(0, STUDY_BLOCK_SEC - st.blockStart));
        const todaySec = Math.min(STUDY_DAILY_CAP_SEC, st.todaySec + add);
        const counted = todaySec - st.todaySec;
        return { study: { ...st, runningSince: null, todaySec, blockStart: st.blockStart + add, totalHours: addHours(st.totalHours, counted), awayAt: away ? end : undefined, pausedAt: end } };
      });
    },
    /** 집중 모드: 공부 중에 다른 앱으로 가면 화면이 꺼지지 않게 잡아 두던 것을 놓고, 떠난 순간까지만 세요. */
    setFocus(on: boolean) {
      try { localStorage.setItem('focus-alive', String(Date.now())); } catch { /* 저장 안 됨 */ } // 켜는 순간부터 지켜봐요
      update((p) => ({ study: { ...p.study, focus: on, awayAt: undefined } }));
    },
    /** 다른 앱에서 돌아옴: 멈춘 자리에서 다시 세거나(resume), 그냥 멈춘 채로 둬요. */
    focusBack(resume: boolean) {
      update((p) => (p.study.awayAt === undefined ? {} : { study: { ...p.study, awayAt: undefined, ...(resume && !p.study.breakDue && !p.study.runningSince ? { runningSince: Date.now() } : {}) } }));
    },
    /** The hour is full: stop the timer (crediting exactly that hour) and require the Bible break before the next one. */
    completeBlock() {
      update((p) => {
        const st = rolledStudy(p.study, Date.now());
        if (!st.runningSince) return st === p.study ? {} : { study: st };
        const add = Math.min((Date.now() - st.runningSince) / 1000, Math.max(0, STUDY_BLOCK_SEC - st.blockStart));
        const todaySec = Math.min(STUDY_DAILY_CAP_SEC, st.todaySec + add);
        const counted = todaySec - st.todaySec;
        return { study: { ...st, runningSince: null, todaySec, blockStart: STUDY_BLOCK_SEC, breakDue: true, totalHours: addHours(st.totalHours, counted) } };
      });
    },
    takeBreakBible() {
      update((p) => ({ study: { ...p.study, breaks: p.study.breaks + 1, breaksToday: (p.study.breaksToday ?? 0) + 1, blockStart: 0, runningSince: null, resumePending: true, breakDue: false, suggested: 0 } }));
    },
    /** 목표는 높일 수는 있지만, 오늘 공부를 시작한 뒤에는 낮출 수 없다 (서버도 같은 규칙; 화면에서 먼저 막는다). */
    setStudyGoal(sec: number) {
      update((p) => {
        const st = rolledStudy(p.study, Date.now());
        if (studySecAt(st, Date.now()) > 0 && st.goalSec && sec < st.goalSec) return st === p.study ? {} : { study: st };
        return { study: { ...st, goalSec: sec } };
      });
    },
    rollDay() { update((p) => (p.study.todayKey === today() ? {} : { study: rolledStudy(p.study, Date.now()) })); },
    markSuggested(n: number) { update((p) => ({ study: { ...p.study, suggested: n } })); },
    markGoalToast(day: string) { update((p) => ({ study: { ...p.study, goalToastDay: day } })); },
    resumeStudy() { update((p) => ({ study: { ...p.study, runningSince: Date.now(), resumePending: false } })); },
    dismissResume() { update((p) => ({ study: { ...p.study, resumePending: false } })); },
    addExam(start: string, end: string) { update((p) => ({ exams: [...p.exams, { start, end }] })); void data.saveExam(start, end); },
    setReaderSize(px: number) { update(() => ({ readerSize: Math.min(24, Math.max(15, px)) })); },
    dismissInstall() { update(() => ({ installDismissed: true })); },
    removeExam(start: string, end: string) { update((p) => ({ exams: p.exams.filter((e) => !(e.start === start && e.end === end)) })); void data.saveExam(start, end, true); },
    setClasses(classes: ClassGroup[]) { setClassList(classes); update(() => ({ classes })); },
    /** Server records replace the local copy (the server is the source of truth once signed in). */
    applyRecords(r: data.MyRecords) {
      update((p) => ({
        readDone: r.readDone, sharedOn: r.sharedOn, highlights: r.highlights, exams: r.exams,
        study: { ...p.study, todayKey: today(), todaySec: Math.max(r.studyToday.seconds, p.study.todayKey === today() ? p.study.todaySec : 0), breaks: r.totalBreaks, breaksToday: r.studyToday.breaks, totalHours: r.totalHours, goalSec: r.goalSec ?? p.study.goalSec },
      }));
    },

  }), [update]);

  return { s, ...actions, toast, toastMsg };
}

type Store = ReturnType<typeof useStoreValue>;
const Ctx = createContext<Store | null>(null);

export function AppStoreProvider({ children }: { children: ReactNode }) {
  const value = useStoreValue();
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): Store {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp outside provider');
  return v;
}

/** Derived values used on several screens. */
export function useDerived() {
  const { s } = useApp();
  const k = today();
  const doneToday = s.readDone[k]?.length ?? 0;
  // Streak: the base (days carried over from before local records) plus consecutive days with at least one chapter read
  // counted back from today, or from yesterday while today is unfinished. Exam days never break it.
  let streak = s.streakBase;
  const d = new Date();
  if (doneToday < 1) d.setDate(d.getDate() - 1);
  for (let i = 0; i < 400; i++) {
    const key = dateKey(d);
    const inExam = s.exams.some((e) => key >= e.start && key <= e.end);
    if ((s.readDone[key]?.length ?? 0) < 1 && !inExam) break;
    streak++;
    d.setDate(d.getDate() - 1);
  }
  const monthChapters = Object.entries(s.readDone).filter(([key]) => key.slice(0, 7) === k.slice(0, 7)).reduce((n, [, v]) => n + v.length, 0);
  const sharedToday = !!s.sharedOn[k];
  const studySec = s.study.todaySec + (s.study.runningSince ? (Date.now() - s.study.runningSince) / 1000 : 0);
  return { doneToday, streak, monthChapters, sharedToday, studySec };
}
