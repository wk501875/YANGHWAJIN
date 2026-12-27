// The app's data, one function per question the screens ask.
// With Supabase configured every call reads/writes the database (row level security decides who may);
// without it the same functions answer from the example data in ./mock.ts, so development still works.

import type { AnonPrayer, BoardKind, ClassGroup, ClassScore, NameCandidate, Person, Post, Role, Suggestion } from './types';
import * as mock from './mock';
import { GOAL_BONUS_HOURS, STUDY_DAY_MIN_SEC } from '../lib/scoring';
import { callFunction, supabase } from './supabase';

const db = () => supabase!;

// ---- example-data backend (no Supabase): an in-memory copy so every screen works the same way
const M = {
  posts: structuredClone(mock.POSTS) as Post[],
  reacted: new Set<string>(),
  anon: structuredClone(mock.ANON) as AnonPrayer[],
  gyoje: [structuredClone(mock.PENDING_GYOJE)] as Post[],
  suggestions: structuredClone(mock.SUGGESTIONS) as Suggestion[],
  liked: new Set<string>(),
  names: structuredClone(mock.NAMES) as NameCandidate[],
  myVote: null as string | null,
  members: [
    { userid: 'p1', id: 'p1', loginId: 'newkid1', name: '서지안', classId: 'g1fA', role: 'student' as Role, approved: false, sex: '자매' },
    { userid: 'p2', id: 'p2', loginId: 'newkid2', name: '문지호', classId: 'g3mA', role: 'student' as Role, approved: false, sex: '형제' },
    ...Object.values(mock.PEOPLE).map((x) => ({ ...x, id: x.userid, loginId: x.userid, role: (x.role ?? 'student') as Role, approved: true, sex: ['minseo', 'yuna', 'haeun', 'seoyeon'].includes(x.userid) ? '자매' : '형제' })),
  ],
};
const MOCK_ME: Person = { userid: 'demo', name: '나', classId: 'g1mB', role: 'student' };
const nid = () => Math.random().toString(36).slice(2);
/** Study days follow Korean time (the server's day), whatever time zone the phone is set to. */
const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

async function uid(): Promise<string> {
  // The session is kept on the phone, so this works without a connection.
  const { data } = await db().auth.getSession();
  if (!data.session) throw new Error('다시 로그인해 주세요.');
  return data.session.user.id;
}

function check<T>(r: { data: T | null; error: { message: string; code?: string } | null }, what: string): T {
  // 로그인 세션 없이 요청이 가면 서버가 "permission denied"로 막아요. 알아들을 수 있게 바꿔요.
  if (r.error && /permission denied for (table|view|function|sequence)/i.test(r.error.message)) throw new Error('로그인이 풀렸어요. 앱을 닫았다 열거나 다시 로그인해 주세요.');
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data as T;
}

type ProfileRow = { id: string; name: string; class_id: string | null; role: Role; title: string | null };
const person = (p: ProfileRow | null | undefined): Person =>
  p ? { userid: p.id, name: p.name, classId: p.class_id ?? '', role: p.role, title: p.title ?? undefined } : { userid: '', name: '(알 수 없음)', classId: '' };
const PROFILE = 'id, name, class_id, role, title';

// ---------------------------------------------------------------- classes

export async function listClasses(): Promise<ClassGroup[]> {
  if (!supabase) return mock.CLASSES;
  const classes = check(await db().from('classes').select('id, name, sex, sort, teacher_name').order('sort'), '분반 목록') as Array<{ id: string; name: string; teacher_name: string | null }>;
  const { data: members } = await db().from('profiles').select('class_id, role, name, approved').eq('approved', true);
  return classes.map((c) => {
    const inClass = (members ?? []).filter((m) => m.class_id === c.id);
    return {
      id: c.id, name: c.name,
      members: inClass.filter((m) => m.role === 'student' || m.role === 'officer').length,
      teacher: inClass.find((m) => m.role === 'teacher')?.name ?? c.teacher_name ?? '',
    };
  });
}

// ---------------------------------------------------------------- my records (load once, write as they happen)

export interface MyRecords {
  readDone: Record<string, number[]>;
  sharedOn: Record<string, true>;
  highlights: Record<string, 'yellow' | 'mint' | 'blue'>;
  exams: Array<{ start: string; end: string }>;
  studyToday: { seconds: number; breaks: number };
  totalHours: number;
  totalBreaks: number;
  goalSec: number | null; // 가장 최근에 정한 하루 목표
}

/** Reads fail loudly: an empty answer from a failed request must never replace what is on the phone. */
function must<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
}

export async function loadMyRecords(): Promise<MyRecords | null> {
  if (!supabase) return null;
  const me = await uid();
  await flushQueue(); // send what was saved while offline first
  const since = `${new Date().getFullYear() - 1}-12-01`;
  const [reads, shares, hl, exams, study] = await Promise.all([
    db().from('reading_logs').select('day, chapter_idx').eq('user_id', me).gte('day', since),
    db().from('shares').select('day').eq('user_id', me).gte('day', since),
    db().from('highlights').select('verse_code, color').eq('user_id', me),
    db().from('exam_periods').select('starts, ends').eq('user_id', me),
    db().from('study_days').select('day, seconds, breaks, goal_sec').eq('user_id', me),
  ]);
  const rReads = must(reads) as Array<{ day: string; chapter_idx: number }>;
  const rShares = must(shares) as Array<{ day: string }>;
  const rHl = must(hl) as Array<{ verse_code: string; color: 'yellow' | 'mint' | 'blue' }>;
  const rExams = must(exams) as Array<{ starts: string; ends: string }>;
  const studyRows = must(study) as Array<{ day: string; seconds: number; breaks: number; goal_sec: number | null }>;

  const readDone: Record<string, number[]> = {};
  for (const r of rReads) (readDone[r.day] ??= []).push(r.chapter_idx);
  const sharedOn: Record<string, true> = Object.fromEntries(rShares.map((r) => [r.day, true as const]));
  const highlights: Record<string, 'yellow' | 'mint' | 'blue'> = Object.fromEntries(rHl.map((r) => [r.verse_code, r.color]));
  let examList = rExams.map((x) => ({ start: x.starts, end: x.ends }));
  const studyByDay = new Map(studyRows.map((r) => [r.day, { seconds: r.seconds, breaks: r.breaks }]));

  // Anything still waiting in the queue counts as done: show it on top of the server's copy.
  for (const op of loadQueue(me)) {
    if (op.t === 'read') { const l = (readDone[op.day] ??= []); if (!l.includes(op.idx)) l.push(op.idx); }
    else if (op.t === 'unread') readDone[op.day] = (readDone[op.day] ?? []).filter((x) => x !== op.idx);
    else if (op.t === 'share') sharedOn[op.day] = true;
    else if (op.t === 'hl') { if (op.color) highlights[op.code] = op.color as 'yellow' | 'mint' | 'blue'; else delete highlights[op.code]; }
    else if (op.t === 'exam') examList = op.del ? examList.filter((x) => !(x.start === op.start && x.end === op.end)) : [...examList.filter((x) => !(x.start === op.start && x.end === op.end)), { start: op.start, end: op.end }];
    else if (op.t === 'study') studyByDay.set(op.day, { seconds: Math.max(studyByDay.get(op.day)?.seconds ?? 0, op.seconds), breaks: Math.max(studyByDay.get(op.day)?.breaks ?? 0, op.breaks) });
  }
  for (const k of Object.keys(readDone)) readDone[k] = [...new Set(readDone[k])].sort();
  let goalSec: number | null = null; let goalDay = '';
  for (const r of studyRows) if (r.goal_sec && r.day >= goalDay) { goalDay = r.day; goalSec = r.goal_sec; }
  for (const op of loadQueue(me)) if (op.t === 'study' && op.goal && op.day >= goalDay) { goalDay = op.day; goalSec = op.goal; }
  const all = [...studyByDay.values()];
  const t = studyByDay.get(today());
  return {
    readDone, sharedOn, highlights, exams: examList,
    studyToday: { seconds: t?.seconds ?? 0, breaks: t?.breaks ?? 0 },
    totalHours: Math.round(all.reduce((n, r) => n + r.seconds, 0) / 360) / 10,
    totalBreaks: all.reduce((n, r) => n + r.breaks, 0),
    goalSec,
  };
}

// ---- write queue: every save goes through here so a missing connection never loses a record.

type Op =
  | { t: 'read'; day: string; idx: number }
  | { t: 'unread'; day: string; idx: number }
  | { t: 'share'; day: string }
  | { t: 'hl'; code: string; color: string | null }
  | { t: 'study'; day: string; seconds: number; breaks: number; running: number | null; goal?: number | null }
  | { t: 'exam'; start: string; end: string; del: boolean };

const queueKey = (me: string) => `goding-queue/v1/${me}`;

function loadQueue(me: string): Op[] {
  try { return JSON.parse(localStorage.getItem(queueKey(me)) ?? '[]') as Op[]; } catch { return []; }
}
function saveQueue(me: string, ops: Op[]) {
  try { if (ops.length) localStorage.setItem(queueKey(me), JSON.stringify(ops)); else localStorage.removeItem(queueKey(me)); } catch { /* storage full or blocked */ }
}

/** Repeats of the same fact collapse: only the latest study time per day and the latest colour per verse matter. */
function coalesce(q: Op[], op: Op): Op[] {
  if (op.t === 'study') return [...q.filter((x) => !(x.t === 'study' && x.day === op.day)), op];
  if (op.t === 'hl') return [...q.filter((x) => !(x.t === 'hl' && x.code === op.code)), op];
  // Marking and un-marking the same chapter cancel out before anything is sent.
  if (op.t === 'read' || op.t === 'unread') {
    const rest = q.filter((x) => !((x.t === 'read' || x.t === 'unread') && x.day === op.day && x.idx === op.idx));
    return [...rest, op];
  }
  if (op.t === 'share') return q.some((x) => JSON.stringify(x) === JSON.stringify(op)) ? q : [...q, op];
  return [...q, op];
}

async function send(me: string, op: Op) {
  const d = db();
  switch (op.t) {
    case 'read': return d.from('reading_logs').upsert({ user_id: me, day: op.day, chapter_idx: op.idx }, { ignoreDuplicates: true });
    case 'unread': return d.from('reading_logs').delete().eq('user_id', me).eq('day', op.day).eq('chapter_idx', op.idx);
    case 'share': return d.from('shares').upsert({ user_id: me, day: op.day }, { ignoreDuplicates: true });
    case 'hl': return op.color
      ? d.from('highlights').upsert({ user_id: me, verse_code: op.code, color: op.color })
      : d.from('highlights').delete().eq('user_id', me).eq('verse_code', op.code);
    case 'study': return d.from('study_days').upsert({
      user_id: me, day: op.day, seconds: op.seconds, breaks: op.breaks,
      running_since: op.running ? new Date(op.running).toISOString() : null, last_seen: new Date().toISOString(),
      ...(op.goal ? { goal_sec: op.goal } : {}), // no goal set: leave the stored one alone
    });
    case 'exam': return op.del
      ? d.from('exam_periods').delete().eq('user_id', me).eq('starts', op.start).eq('ends', op.end)
      : d.from('exam_periods').insert({ user_id: me, starts: op.start, ends: op.end });
  }
}

let flushing: Promise<boolean> | null = null;

/** Send queued saves in order. Stops at the first connection problem and tries again later; a save the server
 * refuses for good (not a connection problem) is dropped so it cannot block the rest. Returns true when the queue is empty. */
export function flushQueue(): Promise<boolean> {
  if (!supabase) return Promise.resolve(true);
  if (flushing) return flushing;
  flushing = (async () => {
    try {
      const me = await uid();
      for (;;) {
        const q = loadQueue(me);
        if (!q.length) return true;
        const r = (await send(me, q[0])) as { error: { message: string; code?: string } | null; status: number };
        const temporary = !!r.error && (r.status === 0 || r.status >= 500 || r.status === 401 || r.status === 403 || r.status === 408 || r.status === 429);
        if (r.error && temporary) return false;
        if (r.error) console.warn('저장을 건너뛰었어요', q[0], r.error.message);
        saveQueue(me, loadQueue(me).filter((x) => JSON.stringify(x) !== JSON.stringify(q[0])));
      }
    } catch {
      return false;
    } finally {
      flushing = null;
    }
  })();
  return flushing;
}

export async function pendingSaves(): Promise<number> {
  if (!supabase) return 0;
  try { return loadQueue(await uid()).length; } catch { return 0; }
}

async function enqueue(op: Op) {
  if (!supabase) return;
  const me = await uid();
  saveQueue(me, coalesce(loadQueue(me), op));
  void flushQueue();
}

export const saveRead = (day: string, idx: number) => enqueue({ t: 'read', day, idx });
export const saveUnread = (day: string, idx: number) => enqueue({ t: 'unread', day, idx });
export const saveShare = (day: string) => enqueue({ t: 'share', day });
export const saveHighlight = (code: string, color: string | null) => enqueue({ t: 'hl', code, color });
export const saveStudyDay = (day: string, seconds: number, breaks: number, runningSince: number | null, goalSec?: number | null) =>
  enqueue({ t: 'study', day, seconds: Math.round(seconds), breaks, running: runningSince, goal: goalSec ?? null });
export const saveExam = (start: string, end: string, remove = false) => enqueue({ t: 'exam', start, end, del: remove });

// ---------------------------------------------------------------- rankings & live

export async function classScores(): Promise<ClassScore[]> {
  if (!supabase) return mock.SCORES;
  const rows = check(await db().from('class_scores').select('*'), '분반 점수') as Array<Record<string, number | string>>;
  return rows.filter((r) => Number(r.members) > 0).map((r) => ({
    classId: String(r.class_id), members: Number(r.members), ...(String(r.class_id).startsWith('solo:') ? { name: `${r.name} 선생님` } : {}),
    avgChapters: Math.round(Number(r.avg_chapters) * 10) / 10, avgShares: Math.round(Number(r.avg_shares) * 10) / 10,
    avgStudyHours: Math.round(Number(r.avg_study_hours) * 10) / 10, avgBonusHours: Math.round(Number(r.avg_bonus_hours ?? 0) * 10) / 10,
    avgAttendBonus: Math.round(Number(r.avg_attend_bonus ?? 0) * 10) / 10,
    participatingRead: Number(r.participating_read), participatingStudy: Number(r.participating_study),
  }));
}

export async function classToday(classId: string): Promise<{ done: number; members: number }> {
  if (!supabase) { const m = mock.CLASSES.find((c) => c.id === classId)?.members ?? 0; return { done: Math.min(m, 5), members: m }; }
  const rows = check(await db().from('today_reading').select('user_id, chapters').eq('class_id', classId), '오늘 읽기') as Array<{ chapters: number }>;
  return { done: rows.filter((r) => r.chapters >= 1).length, members: rows.length };
}

export async function studyingNow(): Promise<Array<{ who: Person; minutes: number }>> {
  if (!supabase) return mock.STUDYING_NOW;
  // Studying = timer started within the last hour (+5 min): a phone left with the screen off still counts until the hour ends.
  const fresh = new Date(Date.now() - 65 * 60 * 1000).toISOString();
  const rows = check(await db().from('study_days').select(`seconds, running_since, profiles!inner(${PROFILE})`)
    .eq('day', today()).not('running_since', 'is', null).gte('running_since', fresh), '공부 중') as unknown as Array<{ seconds: number; running_since: string; profiles: ProfileRow }>;
  return rows.map((r) => ({ who: person(r.profiles), minutes: Math.round((r.seconds + Math.min(3600, (Date.now() - Date.parse(r.running_since)) / 1000)) / 60) }))
    .sort((a, b) => b.minutes - a.minutes);
}

/** This month for the signed-in student: days with 10+ minutes, days the goal was reached, and the bonus that earned. */
export async function myStudyMonth(): Promise<{ days: number; goalDays: number; bonusHours: number }> {
  if (!supabase) return { days: 3, goalDays: 1, bonusHours: 0.5 };
  const me = await uid();
  const start = `${today().slice(0, 7)}-01`;
  const rows = check(await db().from('study_days').select('seconds, goal_sec').eq('user_id', me).gte('day', start), '이번 달 공부') as Array<{ seconds: number; goal_sec: number | null }>;
  const goalDays = rows.filter((r) => r.goal_sec && r.seconds >= r.goal_sec).length;
  return { days: rows.filter((r) => r.seconds >= STUDY_DAY_MIN_SEC).length, goalDays, bonusHours: goalDays * GOAL_BONUS_HOURS };
}

export async function weeklyStudy(): Promise<Array<{ who: Person; hours: number }>> {
  if (!supabase) return mock.WEEK_STUDY;
  const rows = check(await db().from('weekly_study').select('*').order('hours', { ascending: false }).limit(20), '주간 공부') as Array<ProfileRow & { user_id: string; hours: number }>;
  return rows.map((r) => ({ who: person({ ...r, id: r.user_id }), hours: Math.round(Number(r.hours) * 10) / 10 }));
}

export async function examsThisWeek(): Promise<Array<{ classId: string; n: number }>> {
  if (!supabase) return [{ classId: 'g1mA', n: 4 }, { classId: 'g2fA', n: 3 }, { classId: 'g3mA', n: 5 }];
  const d = new Date(); const mon = new Date(d); mon.setDate(d.getDate() - ((d.getDay() + 6) % 7)); const sun = new Date(mon); sun.setDate(mon.getDate() + 6);
  const k = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  const rows = check(await db().from('exam_periods').select(`user_id, profiles!inner(class_id)`).lte('starts', k(sun)).gte('ends', k(mon)), '시험 기간') as unknown as Array<{ user_id: string; profiles: { class_id: string | null } }>;
  const by = new Map<string, Set<string>>();
  for (const r of rows) if (r.profiles.class_id) (by.get(r.profiles.class_id) ?? by.set(r.profiles.class_id, new Set()).get(r.profiles.class_id)!).add(r.user_id);
  return [...by.entries()].map(([classId, s]) => ({ classId, n: s.size }));
}

export async function birthdaysToday(): Promise<Person[]> {
  if (!supabase) return [mock.PEOPLE.minseo];
  const d = new Date(); const md = `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const rows = check(await db().from('profiles').select(PROFILE).eq('birth_md', md).eq('approved', true), '생일') as ProfileRow[];
  return rows.map(person);
}

// ---------------------------------------------------------------- members & approval (staff)

export interface MemberRow extends Person { id: string; approved: boolean; sex: string; userid: string; loginId: string; signupKind?: 'student' | 'teacher' | null }

export async function listMembers(): Promise<MemberRow[]> {
  if (!supabase) return M.members.map((m) => ({ ...m }));
  const rows = check(await db().from('profiles').select('id, userid, name, sex, class_id, role, title, approved, signup_kind').order('name'), '회원 목록') as Array<ProfileRow & { userid: string; sex: string; approved: boolean; signup_kind: 'student' | 'teacher' | null }>;
  return rows.map((r) => ({ ...person(r), id: r.id, approved: r.approved, sex: r.sex, loginId: r.userid, signupKind: r.signup_kind }));
}
/** asTeacher: the head teacher approves someone as a teacher (class may be empty for 부장·교역자). */
export async function approveMember(id: string, classId: string | null, asTeacher = false) {
  if (!supabase) { const m = M.members.find((x) => x.id === id); if (m) { m.approved = true; m.classId = classId ?? ''; if (asTeacher) m.role = 'teacher'; } return; }
  const me = await uid();
  check(await db().from('profiles').update({ approved: true, class_id: classId, approved_by: me, ...(asTeacher ? { role: 'teacher' } : {}) }).eq('id', id), '승인');
}

/** The sign-up request: who I am (student / teacher) and, for students, my class. */
export async function submitSignup(kind: 'student' | 'teacher', classId: string | null) {
  if (!supabase) return;
  const me = await uid();
  check(await db().from('profiles').update({ class_id: classId, signup_kind: kind }).eq('id', me), '가입 요청');
}
export async function rejectMember(id: string) {
  if (!supabase) { M.members = M.members.filter((x) => x.id !== id); return; }
  check(await db().from('profiles').update({ approved: false, class_id: null, signup_kind: null }).eq('id', id), '거절');
}
export async function updateMember(id: string, patch: { role?: Role; class_id?: string | null; title?: string | null }) {
  if (!supabase) { const m = M.members.find((x) => x.id === id); if (m) Object.assign(m, { role: patch.role ?? m.role, classId: patch.class_id === undefined ? m.classId : patch.class_id ?? '', title: patch.title ?? undefined }); return; }
  check(await db().from('profiles').update(patch).eq('id', id), '회원 정보 변경');
}

// ---------------------------------------------------------------- board

type PostRow = {
  id: string; kind: BoardKind; title: string | null; body: string; photos: string[]; created_at: string;
  gyoje_date: string | null; gyoje_word: string | null; gyoje_attendees: string[] | null; gyoje_attendee_names: string[] | null; gyoje_prayers: Array<{ name: string; text: string }> | null;
  gyoje_status: 'pending' | 'approved' | 'revise' | null; gyoje_note: string | null; jbch_post_uid: number | null;
  gyoje_sheet_at: string | null; gyoje_sheet_note: string | null;
  prayer_source: string | null; prayer_for: string | null; answered: boolean; hidden: boolean;
  author: ProfileRow; comments: Array<{ id: string; body: string; created_at: string; hidden: boolean; ext_name: string | null; author: ProfileRow | null }>;
  reactions: Array<{ user_id: string }>;
};

export interface BoardPost extends Post { mine: boolean; reacted: boolean; photoUrls: string[]; note?: string; jbchPosted?: boolean; prayerFor?: string; sheetMarked?: boolean; sheetNote?: string }

async function signed(paths: string[]): Promise<string[]> {
  if (!paths.length) return [];
  const { data } = await db().storage.from('photos').createSignedUrls(paths, 3600);
  return (data ?? []).map((d) => d.signedUrl ?? '').filter(Boolean);
}

export async function listPosts(kind: BoardKind, meId: string): Promise<BoardPost[]> {
  if (!supabase) return M.posts.filter((p) => p.kind === kind).map((p) => ({ ...p, mine: p.by.userid === meId || p.by.userid === MOCK_ME.userid, reacted: M.reacted.has(p.id), photoUrls: [], likes: p.likes + (M.reacted.has(p.id) ? 1 : 0), prayer: p.prayer && { ...p.prayer, count: p.prayer.count + (M.reacted.has(p.id) ? 1 : 0) } }));
  const rows = check(await db().from('posts')
    .select(`*, author:profiles!posts_author_fkey(${PROFILE}), comments(id, body, created_at, hidden, ext_name, author:profiles!comments_author_fkey(${PROFILE})), reactions(user_id)`)
    .eq('kind', kind).order('created_at', { ascending: false }).limit(50), '게시판') as unknown as PostRow[];
  return Promise.all(rows.map(async (r) => ({
    id: r.id, kind: r.kind, by: person(r.author), at: r.created_at, title: r.title ?? undefined, body: r.body,
    photos: r.photos.length, photoUrls: await signed(r.photos), likes: r.reactions.length,
    comments: r.comments.filter((c) => !c.hidden).sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((c) => ({ id: c.id, by: c.author ? person(c.author) : { userid: `ext:${c.id}`, name: c.ext_name ?? '깨사모 회원', classId: '', role: 'student' as Role }, text: c.body, at: c.created_at, ext: !c.author })),
    gyoje: r.gyoje_status ? { date: r.gyoje_date ?? '', word: r.gyoje_word ?? '', attend: r.gyoje_attendee_names?.length ?? r.gyoje_attendees?.length ?? 0, total: 0, status: r.gyoje_status } : undefined,
    prayer: r.kind === 'prayer' ? { source: r.prayer_source ?? '직접 작성', count: r.reactions.length, answered: r.answered } : undefined,
    prayerFor: r.prayer_for ?? undefined,
    mine: r.author?.id === meId, reacted: r.reactions.some((x) => x.user_id === meId),
    note: r.gyoje_note ?? undefined, jbchPosted: r.jbch_post_uid !== null,
    sheetMarked: r.gyoje_sheet_at !== null, sheetNote: r.gyoje_sheet_note ?? undefined,
  })));
}

export async function createPost(kind: BoardKind, body: string, title?: string, photos: File[] = []) {
  if (!supabase) { M.posts.unshift({ id: nid(), kind, by: MOCK_ME, at: new Date().toISOString(), title, body, photos: photos.length, likes: 0, comments: [], prayer: kind === 'prayer' ? { source: '직접 작성', count: 0, answered: false } : undefined }); return; }
  const me = await uid();
  const paths = await uploadPhotos(me, photos);
  check(await db().from('posts').insert({ kind, author: me, body, title: title ?? null, photos: paths }), '글쓰기');
}
export async function deletePost(id: string) {
  if (!supabase) { M.posts = M.posts.filter((p) => p.id !== id); return; }
  check(await db().from('posts').delete().eq('id', id), '글 삭제'); }
export async function editPost(id: string, body: string) {
  if (!supabase) { const p = M.posts.find((x) => x.id === id); if (p) p.body = body; return; }
  check(await db().from('posts').update({ body }).eq('id', id), '글 수정'); }
export async function setAnswered(id: string, answered: boolean) {
  if (!supabase) { const p = M.posts.find((x) => x.id === id); if (p?.prayer) p.prayer.answered = answered; return; }
  check(await db().from('posts').update({ answered }).eq('id', id), '응답 표시'); }
export async function toggleReaction(postId: string, on: boolean) {
  if (!supabase) { if (on) M.reacted.add(postId); else M.reacted.delete(postId); return; }
  const me = await uid();
  check(on ? await db().from('reactions').insert({ post_id: postId, user_id: me }) : await db().from('reactions').delete().eq('post_id', postId).eq('user_id', me), '반응');
}
/** sync: a comment on a 교제록 is also posted on the 깨사모 board (under the commenter's own name). */
export async function addComment(postId: string, body: string, sync = false) {
  if (!supabase) { M.posts.find((p) => p.id === postId)?.comments.push({ id: nid(), by: MOCK_ME, text: body, at: new Date().toISOString() }); return; }
  const me = await uid();
  const row = check(await db().from('comments').insert({ post_id: postId, author: me, body }).select('id').single(), '댓글') as unknown as { id: string };
  // The comment is already saved; if 깨사모 can't be reached now, the 5-minute sync sends it later.
  if (sync) void callFunction('board-sync', { action: 'push', commentId: row.id }).catch(() => undefined);
}
/** Also removes the 깨사모 copy. If that fails the comment is hidden here instead of deleted, so it isn't copied back. */
export async function deleteComment(id: string) {
  if (!supabase) { for (const p of M.posts) p.comments = p.comments.filter((c) => c.id !== id); return; }
  await callFunction('board-sync', { action: 'delete', commentId: id });
}
/** Copy new 깨사모 comments on 교제록 into the app. Returns how many things changed. */
export async function syncGyoje(): Promise<number> {
  if (!supabase) return 0;
  const r = await callFunction<{ changed?: number }>('board-sync', { action: 'pull' });
  return r.changed ?? 0;
}
export async function report(target: { postId?: string; commentId?: string }) {
  if (!supabase) return;
  const me = await uid();
  check(await db().from('reports').insert({ reporter: me, post_id: target.postId ?? null, comment_id: target.commentId ?? null }), '신고');
}
export async function hidePost(id: string) {
  if (!supabase) { M.posts = M.posts.filter((p) => p.id !== id); return; }
  check(await db().from('posts').update({ hidden: true }).eq('id', id), '숨기기'); }

async function uploadPhotos(me: string, files: File[]): Promise<string[]> {
  const out: string[] = [];
  for (const f of files) {
    const ext = (f.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    const path = `${me}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    check(await db().storage.from('photos').upload(path, f, { contentType: f.type || 'image/jpeg' }), '사진 올리기');
    out.push(path);
  }
  return out;
}

// ---------------------------------------------------------------- anonymous prayers

export async function listAnon(): Promise<AnonPrayer[]> {
  if (!supabase) return M.anon.map((a) => ({ ...a }));
  const rows = check(await db().from('anon_prayers').select(`id, body, reply, created_at, author:profiles!anon_prayers_author_fkey(${PROFILE})`).order('created_at', { ascending: false }), '익명 기도제목') as unknown as Array<{ id: string; body: string; reply: string | null; created_at: string; author: ProfileRow }>;
  return rows.map((r) => ({ id: r.id, by: person(r.author), text: r.body, at: r.created_at, reply: r.reply ?? undefined }));
}
export async function addAnon(body: string) {
  if (!supabase) { M.anon.unshift({ id: nid(), by: MOCK_ME, text: body, at: new Date().toISOString() }); return; }
  const me = await uid(); check(await db().from('anon_prayers').insert({ author: me, body }), '익명 기도제목'); }
export async function replyAnon(id: string, reply: string) {
  if (!supabase) { const a = M.anon.find((x) => x.id === id); if (a) a.reply = reply; return; }
  const me = await uid(); check(await db().from('anon_prayers').update({ reply, replied_by: me }).eq('id', id), '답장'); }

// ---------------------------------------------------------------- 교제록

export async function submitGyoje(g: { date: string; word: string; body: string; attendees: string[]; attendeeNames?: string[]; prayers: Array<{ name: string; text: string }>; photos: File[] }) {
  if (!supabase) { M.gyoje.unshift({ id: nid(), kind: 'gyoje', by: MOCK_ME, at: new Date().toISOString(), title: `${g.date.slice(5).replace('-', '/')} 토요교제`, body: g.body, photos: g.photos.length, likes: 0, comments: [], gyoje: { date: g.date, word: g.word, attend: g.attendees.length, total: 0, status: 'pending' } }); return; }
  const me = await uid();
  const paths = await uploadPhotos(me, g.photos);
  check(await db().from('posts').insert({
    kind: 'gyoje', author: me, title: `${g.date.slice(5).replace('-', '/')} 토요교제`, body: g.body, photos: paths,
    gyoje_date: g.date, gyoje_word: g.word, gyoje_attendees: g.attendees, gyoje_attendee_names: g.attendeeNames ?? null, gyoje_prayers: g.prayers.filter((p) => p.text.trim()), gyoje_status: 'pending',
  }), '교제록 제출');
}
/** 수정 요청된 내 교제록을 다시 고칠 때 쓰는 원래 값. */
export interface GyojeDraft { date: string; word: string; body: string; attendeeNames: string[]; prayers: Array<{ name: string; text: string }>; photos: string[] }
export async function getGyojeDraft(id: string): Promise<GyojeDraft | null> {
  if (!supabase) { const g = M.gyoje.find((x) => x.id === id); return g?.gyoje ? { date: g.gyoje.date, word: g.gyoje.word, body: g.body, attendeeNames: [], prayers: [], photos: [] } : null; }
  const { data: r } = await db().from('posts').select('gyoje_date, gyoje_word, body, gyoje_attendee_names, gyoje_prayers, photos').eq('id', id).maybeSingle();
  if (!r) return null;
  const x = r as { gyoje_date: string; gyoje_word: string | null; body: string; gyoje_attendee_names: string[] | null; gyoje_prayers: Array<{ name: string; text: string }> | null; photos: string[] | null };
  return { date: x.gyoje_date, word: x.gyoje_word ?? '', body: x.body, attendeeNames: x.gyoje_attendee_names ?? [], prayers: x.gyoje_prayers ?? [], photos: x.photos ?? [] };
}
/** 고친 교제록을 다시 "승인 대기"로 보내요 (원래 사진은 그대로, 새 사진은 뒤에 붙여요). */
export async function resubmitGyoje(id: string, g: { date: string; word: string; body: string; attendees: string[]; attendeeNames?: string[]; prayers: Array<{ name: string; text: string }>; photos: File[]; keep: string[] }) {
  if (!supabase) { const p = M.gyoje.find((x) => x.id === id); if (p?.gyoje) { p.body = g.body; p.gyoje = { ...p.gyoje, date: g.date, word: g.word, status: 'pending' }; } return; }
  const me = await uid();
  const paths = await uploadPhotos(me, g.photos);
  check(await db().from('posts').update({
    title: `${g.date.slice(5).replace('-', '/')} 토요교제`, body: g.body, photos: [...g.keep, ...paths].slice(0, 10),
    gyoje_date: g.date, gyoje_word: g.word, gyoje_attendees: g.attendees, gyoje_attendee_names: g.attendeeNames ?? null, gyoje_prayers: g.prayers.filter((p) => p.text.trim()), gyoje_status: 'pending', gyoje_note: null,
  }).eq('id', id), '교제록 다시 보내기');
}
export async function pendingGyoje(): Promise<BoardPost[]> {
  if (!supabase) return M.gyoje.filter((g) => g.gyoje?.status !== 'approved').map((g) => ({ ...g, mine: false, reacted: false, photoUrls: [] }));
  const me = await uid();
  return (await listPosts('gyoje', me)).filter((p) => p.gyoje?.status !== 'approved');
}
/** 출석부 반영 결과 (skipped = 아직 시트 연동 전). */
export interface SheetMark { ok: boolean; skipped?: boolean; marked?: number; added?: number; unmatched?: string[]; why?: string }
export function sheetMessage(m?: SheetMark): string {
  if (!m || m.skipped) return '';
  if (!m.ok) return `출석부 반영 못 함 (${m.why ?? '오류'})`;
  return `출석부 ${m.marked}명 표시${m.unmatched?.length ? ` · 못 찾은 이름 ${m.unmatched.join(', ')}` : ''}`;
}
export async function approveGyoje(postId: string): Promise<{ jbchPosted: boolean; why?: string; sheet?: SheetMark }> {
  if (!supabase) { const g = M.gyoje.find((x) => x.id === postId); if (g?.gyoje) { g.gyoje.status = 'approved'; M.posts.unshift(g); for (const p of mock.PENDING_PRAYERS) M.posts.unshift({ id: nid(), kind: 'prayer', by: p.who, at: g.at, body: p.text, likes: 0, comments: [], prayer: { source: `${g.gyoje.date.slice(5).replace('-', '/')} 토요교제`, count: 0, answered: false } }); } return { jbchPosted: false }; }
  return callFunction('gyoje-approve', { postId });
}
/** Approved 교제록 that never reached 깨사모 (the officer's login had expired, 깨사모 was down). */
export async function unpostedGyoje(): Promise<BoardPost[]> {
  if (!supabase) return [];
  const me = await uid();
  return (await listPosts('gyoje', me)).filter((p) => p.gyoje?.status === 'approved' && !p.jbchPosted);
}
export async function retryGyoje(postId: string): Promise<{ jbchPosted: boolean; why?: string }> {
  if (!supabase) return { jbchPosted: true };
  return callFunction('gyoje-approve', { postId, retry: true });
}
/** Approved 교제록 whose attendees haven't reached the attendance sheet (or partly: unmatched names). */
export async function unsheetedGyoje(): Promise<BoardPost[]> {
  if (!supabase) return [];
  const me = await uid();
  return (await listPosts('gyoje', me)).filter((p) => p.gyoje?.status === 'approved' && (!p.sheetMarked || !!p.sheetNote));
}
export async function pushGyojeSheet(postId: string): Promise<SheetMark> {
  if (!supabase) return { ok: true, marked: 0 };
  return (await callFunction<{ sheet: SheetMark }>('attendance', { action: 'push', postId })).sheet;
}
export type SheetMonths = Record<string, Array<{ name: string; cls: string; sat: Record<string, boolean>; sun: Record<string, boolean>; satX?: Record<string, boolean>; sunX?: Record<string, boolean> }>>;
/** 출석부(구글 시트)의 이번 달·지난달 고등 출석. 연동 전이면 configured=false. */
export async function sheetAttendance(): Promise<{ configured: boolean; months: SheetMonths; why?: string }> {
  if (!supabase) return { configured: false, months: {} };
  const d = new Date(Date.now() + 9 * 3600e3); const ym = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}`;
  const y = d.getUTCFullYear(), m = d.getUTCMonth() + 1;
  const months = [m === 1 ? ym(y - 1, 12) : ym(y, m - 1), ym(y, m)];
  return callFunction('attendance', { action: 'read', months });
}
// ---------------------------------------------------------------- 출석 체크 (선생님)

export type AttendDay = { day: string; kind: 'sat' | 'sun' };
/** sat/sun: 참석한 날 true. satX/sunX: 출석부에 불참이라고 적힌 날 (빈칸은 아직 안 적은 것). */
export type AttendStudent = { name: string; cls: string; sat: Record<string, boolean>; sun: Record<string, boolean>; satX: Record<string, boolean>; sunX: Record<string, boolean> };
export type AttendState = 'present' | 'absent' | 'none';
export const attendState = (x: AttendStudent, d: AttendDay): AttendState => (x[d.kind][d.day] ? 'present' : x[`${d.kind}X`]?.[d.day] ? 'absent' : 'none');
export interface AttendanceSheet { configured: boolean; why?: string; days: AttendDay[]; students: AttendStudent[] }

/** 지난달·이번 달 출석부를 학생(분반+이름)별로 합치고, 출석부에 있는 오늘까지의 토/일 날짜를 최근 순으로. */
export function mergeAttendance(months: SheetMonths): Pick<AttendanceSheet, 'days' | 'students'> {
  const by = new Map<string, AttendStudent>();
  for (const x of Object.values(months).flat()) {
    const k = `${x.cls}\u0000${x.name}`;
    const cur = by.get(k) ?? { name: x.name, cls: x.cls, sat: {}, sun: {}, satX: {}, sunX: {} };
    Object.assign(cur.sat, x.sat); Object.assign(cur.sun, x.sun); Object.assign(cur.satX, x.satX ?? {}); Object.assign(cur.sunX, x.sunX ?? {}); by.set(k, cur);
  }
  const students = [...by.values()];
  const days = new Map<string, AttendDay>();
  for (const st of students) for (const kind of ['sat', 'sun'] as const) for (const day of Object.keys(st[kind])) days.set(`${day}|${kind}`, { day, kind });
  return { students, days: [...days.values()].sort((a, b) => b.day.localeCompare(a.day)) };
}

let mockAttend: SheetMonths | null = null;
function mockMonths(): SheetMonths {
  if (mockAttend) return mockAttend;
  const today = new Date(Date.now() + 9 * 3600e3); today.setUTCHours(0, 0, 0, 0);
  const back = (dow: number, weeks: number) => { const d = new Date(today); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() - dow + 7) % 7) - 7 * weeks); return d.toISOString().slice(0, 10); };
  const list = mock.STUDENTS.map((r) => ({
    name: r.who.name, cls: mock.CLASSES.find((c) => c.id === r.who.classId)?.name ?? '',
    sat: Object.fromEntries(r.saturday.map((v, i) => [back(6, 3 - i), !!v])), sun: Object.fromEntries(r.sunday.map((v, i) => [back(0, 3 - i), !!v])),
  }));
  return (mockAttend = { [today.toISOString().slice(0, 7)]: list });
}

const SHEET_KEY = 'att-sheet'; // 마지막으로 읽은 출석부 (이 앱을 켜 둔 동안만, 다시 열 때 바로 보여 주려고)
export function lastAttendanceSheet(): AttendanceSheet | null {
  try { return JSON.parse(sessionStorage.getItem(SHEET_KEY) ?? 'null'); } catch { return null; }
}
export async function attendanceSheet(): Promise<AttendanceSheet> {
  if (!supabase) { await new Promise((r) => setTimeout(r, 600)); return { configured: true, ...mergeAttendance(mockMonths()) }; }
  const r = await sheetAttendance();
  const out = { configured: r.configured, why: r.why, ...mergeAttendance(r.months ?? {}) };
  if (!r.why) try { sessionStorage.setItem(SHEET_KEY, JSON.stringify(out)); } catch { /* 저장 안 됨 */ }
  return out;
}

function setMock(name: string, cls: string, kind: 'sat' | 'sun', date: string, st: AttendState, onlyBlank = false) {
  for (const x of Object.values(mockMonths()).flat()) {
    if (x.name !== name || x.cls !== cls) continue;
    const X = (x[`${kind}X`] ??= {});
    if (onlyBlank && (x[kind][date] || X[date])) continue;
    x[kind][date] = st === 'present'; X[date] = st === 'absent';
  }
}

/** 한 학생의 그 날짜 칸을 참석·불참·빈칸으로 (구글 출석부에 바로 반영). */
export async function checkAttendance(a: { date: string; kind: 'sat' | 'sun'; name: string; cls: string; state: AttendState }): Promise<void> {
  if (!supabase) {
    await new Promise((r) => setTimeout(r, 1500)); // 실제 출석부처럼 조금 걸리게
    setMock(a.name, a.cls, a.kind, a.date, a.state);
    return;
  }
  await callFunction('attendance', { action: 'check', ...a, present: a.state === 'present' });
}

/** 그 반에서 아직 안 적은 학생들을 한꺼번에 불참으로 (참석 칸은 그대로). */
export async function absentRest(a: { date: string; kind: 'sat' | 'sun'; cls: string; names: string[] }): Promise<void> {
  if (!supabase) {
    await new Promise((r) => setTimeout(r, 1800));
    for (const n of a.names) setMock(n, a.cls, a.kind, a.date, 'absent', true);
    return;
  }
  await callFunction('attendance', { action: 'absentRest', ...a });
}

export async function reviseGyoje(postId: string, note: string) {
  if (!supabase) { const g = M.gyoje.find((x) => x.id === postId); if (g?.gyoje) g.gyoje.status = 'revise'; void note; return; }
  check(await db().from('posts').update({ gyoje_status: 'revise', gyoje_note: note }).eq('id', postId), '수정 요청');
}

// ---------------------------------------------------------------- suggestions, names, awards

export async function listSuggestions(meId: string): Promise<Array<Suggestion & { liked: boolean; mine: boolean }>> {
  if (!supabase) return M.suggestions.map((s) => ({ ...s, likes: s.likes + (M.liked.has(s.id) ? 1 : 0), liked: M.liked.has(s.id), mine: s.by.userid === MOCK_ME.userid }));
  const rows = check(await db().from('suggestions').select(`id, title, status, reason, author:profiles!suggestions_author_fkey(${PROFILE}), suggestion_likes(user_id)`).order('created_at', { ascending: false }), '건의') as unknown as Array<{ id: string; title: string; status: Suggestion['status']; reason: string | null; author: ProfileRow; suggestion_likes: Array<{ user_id: string }> }>;
  return rows.map((r) => ({ id: r.id, title: r.title, status: r.status, reason: r.reason ?? undefined, by: person(r.author), likes: r.suggestion_likes.length,
    liked: r.suggestion_likes.some((l) => l.user_id === meId), mine: r.author?.id === meId }));
}
export async function addSuggestion(title: string) {
  if (!supabase) { M.suggestions.unshift({ id: nid(), title, by: MOCK_ME, status: 'new', likes: 0 }); return; }
  const me = await uid(); check(await db().from('suggestions').insert({ author: me, title }), '건의'); }
export async function likeSuggestion(id: string, on: boolean) {
  if (!supabase) { if (on) M.liked.add(id); else M.liked.delete(id); return; }
  const me = await uid();
  check(on ? await db().from('suggestion_likes').insert({ suggestion_id: id, user_id: me }) : await db().from('suggestion_likes').delete().eq('suggestion_id', id).eq('user_id', me), '공감');
}
export async function setSuggestionStatus(id: string, status: Suggestion['status'], reason?: string) {
  if (!supabase) { const x = M.suggestions.find((y) => y.id === id); if (x) { x.status = status; x.reason = reason; } return; }
  check(await db().from('suggestions').update({ status, reason: reason ?? null }).eq('id', id), '상태 변경');
}

export async function listNames(meId: string): Promise<{ names: Array<NameCandidate & { mine: boolean }>; myVote: string | null }> {
  if (!supabase) return { names: M.names.map((n) => ({ ...n, votes: n.votes + (M.myVote === n.id ? 1 : 0), mine: n.by.userid === MOCK_ME.userid })), myVote: M.myVote };
  const [cands, votes] = await Promise.all([
    db().from('name_candidates').select(`id, name, why, finalist, author:profiles!name_candidates_author_fkey(${PROFILE})`).order('created_at'),
    db().from('name_votes').select('user_id, candidate_id'),
  ]);
  const vs = votes.data ?? [];
  const rows = (cands.data ?? []) as unknown as Array<{ id: string; name: string; why: string | null; author: ProfileRow }>;
  return {
    names: rows.map((r) => ({ id: r.id, name: r.name, why: r.why ?? '', by: person(r.author), votes: vs.filter((v) => v.candidate_id === r.id).length, mine: r.author?.id === meId })),
    myVote: vs.find((v) => v.user_id === meId)?.candidate_id ?? null,
  };
}
export async function addName(name: string, why: string) {
  if (!supabase) { M.names.push({ id: nid(), name, why, by: MOCK_ME, votes: 0 }); return; }
  const me = await uid(); check(await db().from('name_candidates').insert({ author: me, name, why }), '이름 후보'); }
export async function vote(candidateId: string | null) {
  if (!supabase) { M.myVote = candidateId; return; }
  const me = await uid();
  check(candidateId ? await db().from('name_votes').upsert({ user_id: me, candidate_id: candidateId }) : await db().from('name_votes').delete().eq('user_id', me), '투표');
}

export async function announceAwards(month: string, word: { classId: string; score: number }, study: { classId: string; score: number }) {
  if (!supabase) return;
  const me = await uid();
  const at = new Date().toISOString();
  check(await db().from('awards').upsert([
    { month, category: 'word', class_id: word.classId, score: word.score, announced_by: me, announced_at: at },
    { month, category: 'study', class_id: study.classId, score: study.score, announced_by: me, announced_at: at },
  ]), '시상 발표');
}

export const live = () => !!supabase;

// ---------------------------------------------------------------- 공지 읽음 확인, 이번 주 현황, 지난달 시상

const seenNotices = new Set<string>();
/** The notice tab opened: record that I saw these notices (once per session each). */
export async function markNoticesRead(ids: string[]): Promise<void> {
  const fresh = ids.filter((i) => !seenNotices.has(i));
  if (!supabase || !fresh.length) return;
  fresh.forEach((i) => seenNotices.add(i));
  const me = await uid();
  const { error } = await db().from('notice_reads').upsert(fresh.map((post_id) => ({ post_id, user_id: me })), { onConflict: 'post_id,user_id', ignoreDuplicates: true });
  if (error) fresh.forEach((i) => seenNotices.delete(i)); // try again next time
}

/** Teachers: notice id → how many of the joined students have read it. */
export async function noticeSummary(): Promise<Record<string, { reads: number; total: number }>> {
  if (!supabase) return Object.fromEntries(M.posts.filter((p) => p.kind === 'notice').map((p) => [p.id, { reads: 2, total: 5 }]));
  const rows = check(await db().rpc('notice_read_summary'), '공지 읽음') as unknown as Array<{ post_id: string; reads: number; total: number }>;
  return Object.fromEntries(rows.map((r) => [r.post_id, { reads: Number(r.reads), total: Number(r.total) }]));
}

export async function noticeReaders(postId: string): Promise<Array<{ who: Person; read: boolean }>> {
  if (!supabase) return mock.STUDENTS.slice(0, 14).map((r, i) => ({ who: r.who, read: i % 3 === 0 }));
  const rows = check(await db().rpc('notice_readers', { p_post: postId }), '공지 읽음') as unknown as Array<{ user_id: string; read: boolean }>;
  const ids = rows.map((r) => r.user_id);
  const people = ids.length ? check(await db().from('profiles').select(PROFILE).in('id', ids), '회원') as unknown as ProfileRow[] : [];
  const byId = new Map(people.map((p) => [p.id, p]));
  return rows.flatMap((r) => { const p = byId.get(r.user_id); return p ? [{ who: person(p), read: r.read }] : []; })
    .sort((a, b) => Number(a.read) - Number(b.read) || a.who.name.localeCompare(b.who.name, 'ko'));
}

export async function nudgeNotice(postId: string): Promise<number> {
  if (!supabase) return 5;
  const n = check(await db().rpc('nudge_notice', { p_post: postId }), '다시 알리기');
  return Number(n);
}

/** Teachers: students who haven't read anything since Monday. */
export async function inactiveThisWeek(): Promise<Person[]> {
  if (!supabase) return mock.STUDENTS.filter((r) => r.chapters === 0).map((r) => r.who);
  const rows = check(await db().rpc('inactive_this_week'), '이번 주 현황') as unknown as Array<{ user_id: string }>;
  const ids = rows.map((r) => r.user_id);
  if (!ids.length) return [];
  const people = check(await db().from('profiles').select(PROFILE).in('id', ids), '회원') as unknown as ProfileRow[];
  return people.map(person).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
}

/** Awards announced in the last week, newest first (shown on Home for a few days). */
export async function recentAwards(): Promise<Array<{ category: 'word' | 'study'; classId: string; month: string }>> {
  if (!supabase) return [];
  const since = new Date(Date.now() - 7 * 86400000).toISOString();
  const rows = check(await db().from('awards').select('month, category, class_id').gte('announced_at', since).order('announced_at', { ascending: false }), '시상') as Array<{ month: string; category: 'word' | 'study'; class_id: string }>;
  return rows.map((r) => ({ category: r.category, classId: r.class_id, month: r.month }));
}

// ---------------------------------------------------------------- student status (staff)

export interface StudentStatus { who: Person; joined: boolean; chapters: number; hours: number; saturdays: number; saturdayTotal: number; sundays?: number; sundayTotal?: number; missedTwo: boolean }
export interface StatusResult { rows: StudentStatus[]; source: 'sheet' | 'app'; sheetConfigured: boolean; sheetWhy?: string }

/** 출석부 기준 출석: 이번 달 토/일 참석 수와, 최근 토요일 2번 또는 주일 2번 연속 불참. */
export function sheetCounts(months: SheetMonths, name: string, cls: string | undefined, thisMonth: string) {
  const all = Object.values(months).flat();
  const hits = all.filter((x) => x.name === name);
  const mine = hits.some((x) => x.cls === cls) ? hits.filter((x) => x.cls === cls) : hits;
  if (!mine.length) return null;
  const merge = (k: 'sat' | 'sun') => Object.assign({}, ...mine.map((x) => x[k])) as Record<string, boolean>;
  const sat = merge('sat'), sun = merge('sun');
  const inMonth = (o: Record<string, boolean>) => Object.entries(o).filter(([d]) => d.startsWith(thisMonth));
  const lastTwoMissed = (o: Record<string, boolean>) => { const v = Object.keys(o).sort().slice(-2).map((d) => o[d]); return v.length === 2 && !v[0] && !v[1]; };
  return {
    saturdays: inMonth(sat).filter(([, v]) => v).length, saturdayTotal: inMonth(sat).length,
    sundays: inMonth(sun).filter(([, v]) => v).length, sundayTotal: inMonth(sun).length,
    missedTwo: lastTwoMissed(sat) || lastTwoMissed(sun),
  };
}

export async function studentStatus(): Promise<StatusResult> {
  if (!supabase) {
    const twoMissed = (a: number[]) => a.some((v, i) => i > 0 && v === 0 && a[i - 1] === 0);
    return { source: 'app', sheetConfigured: false, rows: mock.STUDENTS.map((r) => ({ who: r.who, joined: true, chapters: r.chapters, hours: r.hours, saturdays: r.saturday.filter(Boolean).length, saturdayTotal: 4, missedTwo: twoMissed(r.saturday) || twoMissed(r.sunday) })) };
  }
  const sheetP = sheetAttendance().catch((e) => ({ configured: true, months: {} as SheetMonths, why: e instanceof Error ? e.message : String(e) }));
  const d = new Date();
  const start = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
  const [roster, people, reads, study, gyoje] = await Promise.all([
    db().from('roster').select('name, class_id').eq('kind', 'student'),
    db().from('profiles').select(PROFILE + ', approved').eq('approved', true).in('role', ['student', 'officer']),
    db().from('reading_logs').select('user_id').gte('day', start),
    db().from('study_days').select('user_id, seconds').gte('day', start),
    db().from('posts').select('gyoje_date, gyoje_attendees, gyoje_attendee_names').eq('kind', 'gyoje').eq('gyoje_status', 'approved').order('gyoje_date', { ascending: false }).limit(12),
  ]);
  const sheet = await sheetP;
  const thisMonth = start.slice(0, 7);
  const useSheet = sheet.configured && !!sheet.months[thisMonth]?.length;
  const sats = (gyoje.data ?? []) as Array<{ gyoje_date: string; gyoje_attendees: string[] | null; gyoje_attendee_names: string[] | null }>;
  const monthSats = sats.filter((g) => g.gyoje_date >= start);
  const profiles = (people.data ?? []) as unknown as ProfileRow[];
  // Everyone on the roster, plus approved members who aren't on it.
  const rows: Array<{ name: string; classId: string; profile?: ProfileRow }> = [
    ...((roster.data ?? []) as Array<{ name: string; class_id: string }>).map((r) => ({ name: r.name, classId: r.class_id, profile: profiles.find((p) => p.name === r.name && p.class_id === r.class_id) })),
  ];
  for (const p of profiles) if (!rows.some((r) => r.profile?.id === p.id)) rows.push({ name: p.name, classId: p.class_id ?? '', profile: p });
  const was = (g: (typeof sats)[number], r: (typeof rows)[number]) => (g.gyoje_attendee_names ?? []).includes(r.name) || (!!r.profile && (g.gyoje_attendees ?? []).includes(r.profile.id));
  const clsRows = useSheet ? ((await db().from('classes').select('id, name')).data ?? []) as Array<{ id: string; name: string }> : [];
  const clsName = (id: string) => clsRows.find((c) => c.id === id)?.name;
  const out = rows.map((r) => {
    const attended = sats.map((g) => was(g, r));
    const id = r.profile?.id;
    const fromSheet = useSheet ? sheetCounts(sheet.months, r.name, clsName(r.classId), thisMonth) : null;
    return {
      who: r.profile ? person(r.profile) : { userid: `roster:${r.classId}:${r.name}`, name: r.name, classId: r.classId },
      joined: !!r.profile,
      chapters: id ? (reads.data ?? []).filter((x) => x.user_id === id).length : 0,
      hours: id ? Math.round((study.data ?? []).filter((x) => x.user_id === id).reduce((n, x) => n + x.seconds, 0) / 360) / 10 : 0,
      saturdays: monthSats.filter((g) => was(g, r)).length,
      saturdayTotal: monthSats.length,
      missedTwo: attended.length >= 2 && !attended[0] && !attended[1], // 최근 토요교제 2번 연속 불참 (앱 교제록 기준)
      ...(useSheet ? (fromSheet ?? { saturdays: 0, saturdayTotal: 0, sundays: 0, sundayTotal: 0, missedTwo: false }) : {}),
    };
  }).sort((a, b) => a.who.classId.localeCompare(b.who.classId) || a.who.name.localeCompare(b.who.name));
  return { rows: out, source: useSheet ? 'sheet' : 'app', sheetConfigured: sheet.configured, sheetWhy: sheet.why };
}

export async function deleteSuggestion(id: string) {
  if (!supabase) { M.suggestions = M.suggestions.filter((x) => x.id !== id); return; }
  check(await db().from('suggestions').delete().eq('id', id), '건의 삭제');
}

// ---------------------------------------------------------------- notifications

export interface AppNotification { id: number; kind: string; title: string; body?: string; link?: string; at: string; read: boolean }

const MOCK_NOTES: AppNotification[] = [
  { id: 1, kind: 'notice', title: '새 공지', body: '12월 겨울 수련회 신청 안내', link: '/board?tab=notice', at: new Date(Date.now() - 3600e3).toISOString(), read: false },
  { id: 2, kind: 'comment', title: '내 글에 댓글이 달렸어요', body: '같이 기도할게!', link: '/board?tab=prayer', at: new Date(Date.now() - 86400e3).toISOString(), read: true },
];

export async function listNotifications(): Promise<AppNotification[]> {
  if (!supabase) return MOCK_NOTES.map((n) => ({ ...n }));
  const rows = check(await db().from('notifications').select('id, kind, title, body, link, created_at, read_at').order('created_at', { ascending: false }).limit(50), '알림') as Array<{ id: number; kind: string; title: string; body: string | null; link: string | null; created_at: string; read_at: string | null }>;
  return rows.map((r) => ({ id: r.id, kind: r.kind, title: r.title, body: r.body ?? undefined, link: r.link ?? undefined, at: r.created_at, read: !!r.read_at }));
}
export async function unreadCount(): Promise<number> {
  if (!supabase) return MOCK_NOTES.filter((n) => !n.read).length;
  const { count } = await db().from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null);
  return count ?? 0;
}
export async function markAllRead() {
  if (!supabase) { MOCK_NOTES.forEach((n) => { n.read = true; }); return; }
  const me = await uid();
  // Best effort: if it fails the notifications simply stay unread and are marked next time.
  await db().from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', me).is('read_at', null);
}

/** 분반에 알리기: returns how many classmates were notified. Once a day. */
export async function nudgeClass(): Promise<number> {
  if (!supabase) return 5;
  const { data, error } = await db().rpc('nudge_class');
  if (error) throw new Error(error.message.replace(/^.*?: /, ''));
  return Number(data ?? 0);
}

// ---------------------------------------------------------------- web push

function b64ToBytes(b64: string): Uint8Array {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export function pushSupported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export async function pushEnabled(): Promise<boolean> {
  if (!pushSupported()) return false;
  const reg = await navigator.serviceWorker.getRegistration();
  return !!(await reg?.pushManager.getSubscription());
}

/** Ask permission, subscribe this phone and save the subscription. Throws a readable message on failure. */
export async function enablePush(): Promise<void> {
  if (!pushSupported()) throw new Error('이 브라우저는 알림을 지원하지 않아요. 아이폰은 홈 화면에 추가한 뒤 켜 주세요.');
  if (!supabase) throw new Error('개발 모드에서는 알림을 켤 수 없어요.');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('알림 권한이 꺼져 있어요. 휴대폰 설정에서 이 앱의 알림을 허용해 주세요.');
  const reg = await navigator.serviceWorker.ready;
  const { data: cfg } = await db().from('app_config').select('value').eq('key', 'vapid_public').single();
  if (!cfg?.value) throw new Error('알림 설정을 불러오지 못했어요.');
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(cfg.value) });
  const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
  const me = await uid();
  check(await db().from('push_subscriptions').upsert({ endpoint: j.endpoint, user_id: me, p256dh: j.keys.p256dh, auth: j.keys.auth }), '알림 켜기');
}

export async function disablePush(): Promise<void> {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  if (supabase) await db().from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
  await sub.unsubscribe();
}

// ---------------------------------------------------------------- 고등부 달력

export interface CalEvent { id?: string; date: string; endDate?: string; title: string; source: 'app' | 'church' | 'jbch' | 'exam'; place?: string }
/** 달력 목록. missed = 못 불러온 곳 (예: ['교회']) — 비어 보여도 실패일 수 있어서 알려 줘요. */
export type CalList = CalEvent[] & { missed?: string[] };
const CHURCH_ID = '86';
const YOUTH_GCODE = 4468; // 일산교회 홈페이지 일정의 "중고등부"

/** 이번 주 주암송 (일산교회 기준). 하루 한 번만 받아 두고, 실패하면 지난번 것을 보여 줘요. */
export interface MemoryVerse { label: string; text: string }
export async function weeklyMemory(): Promise<MemoryVerse | null> {
  if (!supabase) return { label: '미가 7:19', text: '다시 우리를 긍휼히 여기셔서 우리의 죄악을 발로 밟으시고 우리의 모든 죄를 깊은 바다에 던지시리이다' };
  const key = 'memory:week';
  let saved: { day: string; v: MemoryVerse } | null = null;
  try { saved = JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { /* ignore */ }
  if (saved && saved.day === today()) return saved.v;
  try {
    const r = await callFunction<{ this?: { label?: string; text?: string } }>('jbch', { path: '/ex/bible_memory.php', body: { chId: CHURCH_ID } });
    const v = r?.this?.label && r.this.text ? { label: r.this.label, text: r.this.text } : null;
    if (v) try { localStorage.setItem(key, JSON.stringify({ day: today(), v })); } catch { /* storage full */ }
    return v ?? saved?.v ?? null;
  } catch {
    return saved?.v ?? null;
  }
}

export async function calendar(fromKey: string, toKey: string, myExams: Array<{ start: string; end: string }>): Promise<CalList> {
  const exams: CalEvent[] = myExams.filter((e) => e.end >= fromKey && e.start <= toKey).map((e) => ({ date: e.start, endDate: e.end, title: '내 시험 기간', source: 'exam' }));
  if (!supabase) return [...mock.EVENTS.map((e) => ({ ...e, source: e.source as CalEvent['source'] })), ...exams].sort((a, b) => a.date.localeCompare(b.date));
  type Sched = { id: number; title: string; start_date: string; end_date: string; gCode: number | null };
  type Sem = { id: number; title: string; dateStart: string; dateEnd: string; churchname?: string; location?: string };
  const missed: string[] = [];
  const [ev, church, sem] = await Promise.all([
    db().from('events').select('id, title, starts, ends').lte('starts', toKey).or(`ends.gte.${fromKey},and(ends.is.null,starts.gte.${fromKey})`),
    callFunction<{ list?: Sched[] }>('jbch', { path: '/ex/church_schedule.php', body: { chId: CHURCH_ID, act: 'list', start: fromKey, end: toKey, limit: 500 } }).catch(() => { missed.push('교회'); return { list: [] }; }),
    callFunction<Sem[] | { result?: Sem[] } | null>('jbch', { path: '/ex/sche_seminar.php', body: { start: fromKey, end: toKey, chId: CHURCH_ID } }).catch(() => { missed.push('선교회'); return []; }),
  ]);
  const semRows = Array.isArray(sem) ? sem : sem?.result ?? [];
  if (ev.error) { if (/permission denied/i.test(ev.error.message)) throw new Error('로그인이 풀렸어요. 다시 로그인해 주세요.'); missed.push('고등부'); }
  const out: CalList = [
    ...(ev.data ?? []).map((e) => ({ id: e.id, date: e.starts, endDate: e.ends ?? undefined, title: e.title, source: 'app' as const })),
    ...(church.list ?? []).filter((x) => x.gCode === null || x.gCode === YOUTH_GCODE)
      .map((x) => ({ date: x.start_date, endDate: x.end_date !== x.start_date ? x.end_date : undefined, title: x.title, source: 'church' as const })),
    ...semRows.map((x) => ({ date: x.dateStart, endDate: x.dateEnd !== x.dateStart ? x.dateEnd : undefined, title: x.title, source: 'jbch' as const, place: x.location || undefined })),
    ...exams,
  ].sort((a, b) => a.date.localeCompare(b.date));
  if (missed.length === 3) throw new Error('일정을 불러오지 못했어요');
  out.missed = missed;
  return out;
}

export async function addEvent(title: string, starts: string, ends?: string) {
  if (!supabase) { mock.EVENTS.push({ date: starts, endDate: ends, title, source: 'app' }); return; }
  const me = await uid();
  check(await db().from('events').insert({ title, starts, ends: ends || null, created_by: me }), '일정 등록');
}
export async function deleteEvent(id: string) {
  check(await db().from('events').delete().eq('id', id), '일정 삭제');
}

// ---------------------------------------------------------------- 2027 분반 편성 명단

export interface RosterRow { name: string; sex: string; classId: string | null; kind: 'student' | 'teacher' | 'staff' }

/** Sign-up helper: my class from the roster, if my 깨사모 name and sex match exactly one entry. */
export async function rosterMatch(): Promise<{ classId: string | null; kind: string } | null> {
  if (!supabase) return null;
  const { data } = await db().rpc('my_roster_match');
  const row = Array.isArray(data) ? data[0] : null;
  return row ? { classId: row.class_id, kind: row.kind } : null;
}

export async function listRoster(): Promise<RosterRow[]> {
  if (!supabase) return mock.STUDENTS.map((s) => ({ name: s.who.name, sex: '형제', classId: s.who.classId, kind: 'student' as const }));
  const rows = check(await db().from('roster').select('name, sex, class_id, kind').order('name'), '분반 명단') as Array<{ name: string; sex: string; class_id: string | null; kind: RosterRow['kind'] }>;
  return rows.map((r) => ({ name: r.name, sex: r.sex, classId: r.class_id, kind: r.kind }));
}

// ---------------------------------------------------------------- 임원 당번표

export type DutyRow = { label: string; who: string };
export interface OfficerDuties { month: string; sunday: DutyRow[]; mcheyne: DutyRow[] }
const MOCK_DUTIES: Record<string, OfficerDuties> = {};

/** The duty table for a month (YYYY-MM), or null when none was made yet. */
export async function officerDuties(month: string): Promise<OfficerDuties | null> {
  if (!supabase) return MOCK_DUTIES[month] ? structuredClone(MOCK_DUTIES[month]) : null;
  const r = check(await db().from('officer_duties').select('month, sunday, mcheyne').eq('month', month).maybeSingle(), '당번표') as
    { month: string; sunday: Array<{ role: string; who: string }>; mcheyne: Array<{ day: string; who: string }> } | null;
  if (!r) return null;
  return { month: r.month, sunday: r.sunday.map((x) => ({ label: x.role, who: x.who })), mcheyne: r.mcheyne.map((x) => ({ label: x.day, who: x.who })) };
}
export async function saveOfficerDuties(d: OfficerDuties) {
  if (!supabase) { MOCK_DUTIES[d.month] = structuredClone(d); return; }
  const me = await uid();
  check(await db().from('officer_duties').upsert({
    month: d.month, updated_by: me, updated_at: new Date().toISOString(),
    sunday: d.sunday.map((x) => ({ role: x.label, who: x.who })), mcheyne: d.mcheyne.map((x) => ({ day: x.label, who: x.who })),
  }), '당번표 저장');
}

// ---------------------------------------------------------------- 선생님 홈 카드

export interface TeacherTodo { signups: number; gyoje: number; anon: number; inactive: Person[] }
/** 홈의 "선생님 할 일" 카드: 관리자 홈의 숫자들을 한 번에. 하나가 실패해도 나머지는 보여 줘요. */
export async function teacherTodo(): Promise<TeacherTodo> {
  let failed = 0;
  const safe = <T,>(p: Promise<T>, d: T) => p.catch(() => { failed++; return d; });
  const [members, gyoje, anon, inactive] = await Promise.all([
    safe(listMembers(), [] as MemberRow[]), safe(pendingGyoje(), [] as BoardPost[]), safe(listAnon(), [] as AnonPrayer[]), safe(inactiveThisWeek(), [] as Person[]),
  ]);
  if (failed === 4) throw new Error('선생님 할 일을 불러오지 못했어요');
  return {
    signups: members.filter((m) => !m.approved && (m.classId || m.signupKind)).length,
    gyoje: gyoje.filter((g) => g.gyoje?.status === 'pending').length,
    anon: anon.filter((a) => !a.reply).length,
    inactive,
  };
}
