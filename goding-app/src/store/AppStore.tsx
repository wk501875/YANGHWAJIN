// App state. For now it lives in the browser (localStorage) so the app is usable end to end;
// the server phase replaces these mutations with API calls without changing the screens.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AnonPrayer, AppUser, NameCandidate, Person, Post, Role, Suggestion } from '../api/types';
import * as mock from '../api/mock';
import { logout } from '../api/jbch';
import { dateKey } from '../lib/mccheyne';

export const STUDY_BLOCK_SEC = 60 * 60; // 1시간마다 쉬는 시간
export const STUDY_DAILY_CAP_SEC = 12 * 60 * 60;
export const STUDY_AWAY_GRACE_MS = 10 * 60 * 1000; // leaving the app longer than this stops the timer at the moment you left

interface State {
  hash: string | null;
  user: AppUser | null;
  readDone: Record<string, number[]>; // dateKey → done chapter indexes (0..3)
  startedOn: string | null; // first day this user used the app (밀린 읽기 counts from here)
  readerSize: number; // 성경 글자 크기 px
  installDismissed: boolean;
  streakBase: number; // days before the first local record
  sharedOn: Record<string, true>;
  highlights: Record<string, 'yellow' | 'mint' | 'blue'>;
  study: { todayKey: string; todaySec: number; runningSince: number | null; blockStart: number; breaks: number; totalHours: number; lastSeen?: number; resumePending?: boolean };
  exams: Array<{ start: string; end: string }>;
  liked: Record<string, true>;
  prayed: Record<string, true>;
  posts: Post[];
  pendingGyoje: Post | null;
  anon: AnonPrayer[];
  suggestions: Suggestion[];
  suggestionLikes: Record<string, true>;
  names: NameCandidate[];
  myVote: string | null;
  myNames: number;
}

const KEY = 'goding-app/v1';
const today = () => dateKey(new Date());

function initial(): State {
  return {
    hash: null,
    user: null,
    readDone: {},
    startedOn: null,
    readerSize: 18,
    installDismissed: false,
    streakBase: 0,
    sharedOn: {},
    highlights: {},
    study: { todayKey: today(), todaySec: 0, runningSince: null, blockStart: 0, breaks: 0, totalHours: 0 },
    exams: [],
    liked: {},
    prayed: {},
    posts: mock.POSTS,
    pendingGyoje: mock.PENDING_GYOJE,
    anon: mock.ANON,
    suggestions: mock.SUGGESTIONS,
    suggestionLikes: {},
    names: mock.NAMES,
    myVote: null,
    myNames: 0,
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
  return { userid: u.userid, name: u.username, classId: u.classId ?? '', role: u.role, title: u.title };
}

function useStoreValue() {
  const [s, setS] = useState<State>(load);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimer = useRef<number>();

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage blocked: keep in memory */ }
  }, [s]);

  // Roll the study day over at midnight.
  useEffect(() => {
    if (s.study.todayKey !== today()) setS((p) => ({ ...p, study: { ...p.study, todayKey: today(), todaySec: 0 } }));
  }, [s.study.todayKey]);

  const toast = useCallback((m: string) => {
    setToastMsg(m);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastMsg(null), 2400);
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
      update((p) => {
        const k = day ?? today();
        const done = new Set(p.readDone[k] ?? []);
        done.add(idx);
        return { readDone: { ...p.readDone, [k]: [...done].sort() } };
      });
    },
    share() {
      let first = false;
      update((p) => { first = !p.sharedOn[today()]; return { sharedOn: { ...p.sharedOn, [today()]: true } }; });
      return first;
    },
    highlight(code: string, color: 'yellow' | 'mint' | 'blue' | null) {
      update((p) => {
        const h = { ...p.highlights };
        if (color) h[code] = color; else delete h[code];
        return { highlights: h };
      });
    },

    startStudy() { update((p) => ({ study: { ...p.study, runningSince: Date.now(), lastSeen: Date.now(), resumePending: false, blockStart: p.study.blockStart || 0 } })); },
    /** Stop the timer. `at` = when to stop counting (defaults to now); never counts past the end of the current hour. */
    pauseStudy(at?: number) {
      update((p) => {
        if (!p.study.runningSince) return {};
        const end = Math.max(p.study.runningSince, at ?? Date.now());
        const add = Math.min((end - p.study.runningSince) / 1000, Math.max(0, STUDY_BLOCK_SEC - p.study.blockStart));
        const todaySec = Math.min(STUDY_DAILY_CAP_SEC, p.study.todaySec + add);
        const counted = todaySec - p.study.todaySec;
        return { study: { ...p.study, runningSince: null, todaySec, blockStart: p.study.blockStart + add, totalHours: Math.round((p.study.totalHours + counted / 3600) * 10) / 10 } };
      });
    },
    /** Called every few seconds while the timer runs and the app is on screen. */
    heartbeat() { update((p) => (p.study.runningSince ? { study: { ...p.study, lastSeen: Date.now() } } : {})); },
    takeBreakBible() {
      update((p) => ({ study: { ...p.study, breaks: p.study.breaks + 1, blockStart: 0, runningSince: null, resumePending: true } }));
    },
    resumeStudy() { update((p) => ({ study: { ...p.study, runningSince: Date.now(), lastSeen: Date.now(), resumePending: false } })); },
    dismissResume() { update((p) => ({ study: { ...p.study, resumePending: false } })); },
    addExam(start: string, end: string) { update((p) => ({ exams: [...p.exams, { start, end }] })); },
    setReaderSize(px: number) { update(() => ({ readerSize: Math.min(24, Math.max(15, px)) })); },
    dismissInstall() { update(() => ({ installDismissed: true })); },
    removeExam(start: string, end: string) { update((p) => ({ exams: p.exams.filter((e) => !(e.start === start && e.end === end)) })); },

    toggleLike(id: string) { update((p) => { const l = { ...p.liked }; if (l[id]) delete l[id]; else l[id] = true; return { liked: l }; }); },
    togglePray(id: string) { update((p) => { const l = { ...p.prayed }; if (l[id]) delete l[id]; else l[id] = true; return { prayed: l }; }); },
    addComment(postId: string, by: Person, text: string) {
      update((p) => ({ posts: p.posts.map((x) => x.id === postId ? { ...x, comments: [...x.comments, { id: crypto.randomUUID(), by, text, at: new Date().toISOString() }] } : x) }));
    },
    addPrayer(by: Person, text: string) {
      update((p) => ({ posts: [{ id: crypto.randomUUID(), kind: 'prayer', by, at: new Date().toISOString(), body: text, likes: 0, comments: [], prayer: { source: '직접 작성', count: 0, answered: false } }, ...p.posts] }));
    },
    addAnon(by: Person, text: string) { update((p) => ({ anon: [...p.anon, { id: crypto.randomUUID(), by, text, at: new Date().toISOString() }] })); },
    replyAnon(id: string, reply: string) { update((p) => ({ anon: p.anon.map((a) => a.id === id ? { ...a, reply } : a) })); },
    markAnswered(id: string) { update((p) => ({ posts: p.posts.map((x) => x.id === id && x.prayer ? { ...x, prayer: { ...x.prayer, answered: !x.prayer.answered } } : x) })); },

    submitGyoje(post: Post) { update(() => ({ pendingGyoje: post })); },
    approveGyoje() {
      update((p) => {
        if (!p.pendingGyoje) return {};
        const g = p.pendingGyoje;
        const prayers: Post[] = mock.PENDING_PRAYERS.map((x) => ({
          id: crypto.randomUUID(), kind: 'prayer', by: x.who, at: g.at, body: x.text, likes: 0, comments: [],
          prayer: { source: `${g.gyoje!.date.slice(5).replace('-', '/')} 토요교제`, count: 0, answered: false },
        }));
        return { pendingGyoje: null, posts: [{ ...g, gyoje: { ...g.gyoje!, status: 'approved' } }, ...prayers, ...p.posts] };
      });
    },
    reviseGyoje() { update((p) => ({ pendingGyoje: p.pendingGyoje ? { ...p.pendingGyoje, gyoje: { ...p.pendingGyoje.gyoje!, status: 'revise' } } : null })); },

    addSuggestion(by: Person, title: string) { update((p) => ({ suggestions: [{ id: crypto.randomUUID(), title, by, status: 'new', likes: 0 }, ...p.suggestions] })); },
    likeSuggestion(id: string) { update((p) => { const l = { ...p.suggestionLikes }; if (l[id]) delete l[id]; else l[id] = true; return { suggestionLikes: l }; }); },
    setSuggestionStatus(id: string, status: Suggestion['status'], reason?: string) {
      update((p) => ({ suggestions: p.suggestions.map((x) => x.id === id ? { ...x, status, reason } : x) }));
    },
    addName(by: Person, name: string, why: string) {
      update((p) => ({ names: [...p.names, { id: crypto.randomUUID(), name, why, by, votes: 0 }], myNames: p.myNames + 1 }));
    },
    vote(id: string) { update((p) => ({ myVote: p.myVote === id ? null : id })); },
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
  // Streak: the base (days carried over from before local records) plus consecutive full days
  // counted back from today, or from yesterday while today is unfinished. Exam days never break it.
  let streak = s.streakBase;
  const d = new Date();
  if (doneToday < 4) d.setDate(d.getDate() - 1);
  for (let i = 0; i < 400; i++) {
    const key = dateKey(d);
    const inExam = s.exams.some((e) => key >= e.start && key <= e.end);
    if ((s.readDone[key]?.length ?? 0) < 4 && !inExam) break;
    streak++;
    d.setDate(d.getDate() - 1);
  }
  const monthChapters = Object.entries(s.readDone).filter(([key]) => key.slice(0, 7) === k.slice(0, 7)).reduce((n, [, v]) => n + v.length, 0);
  const sharedToday = !!s.sharedOn[k];
  const studySec = s.study.todaySec + (s.study.runningSince ? (Date.now() - s.study.runningSince) / 1000 : 0);
  return { doneToday, streak, monthChapters, sharedToday, studySec };
}
