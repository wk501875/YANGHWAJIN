// 깨사모(선교회) API, as the app sees it.
//
// The tokenId must never reach the browser, so the app never calls https://api.jbch.org directly:
// - login goes through the Supabase `login` function (returns a Supabase session),
// - public read-only endpoints (토브성경, 일정, 주암송) go through the `jbch` proxy function,
// - 교제록 posting happens server-side in `gyoje-approve`.
// Without Supabase settings the app runs on the example data in ./mock.ts.

import type { Chapter, Member, Verse } from './types';
import { BOOK_NAMES, segmentCodes } from '../lib/mccheyne';
import * as mock from './mock';
import { callFunction, supabase } from './supabase';

export const isMock = !supabase;

/** The session is gone or invalid; the user must log in again. Other errors (offline, timeouts) are not this. */
export class SessionExpired extends Error {}

const device = () => (/iPhone|iPad/.test(navigator.userAgent) ? 'iPhone' : /Android/.test(navigator.userAgent) ? 'Android' : 'Web');

/** 깨사모 아이디로 로그인. Returns an opaque session marker for the store. */
export async function login(userid: string, password: string): Promise<string> {
  if (!supabase) return mock.login(userid, password);
  const r = await callFunction<{ status: string; session: { access_token: string; refresh_token: string } }>('login', { userid, password, device: device() });
  const { error } = await supabase.auth.setSession(r.session);
  if (error) throw new Error('로그인 세션을 만들지 못했어요.');
  return 'supabase';
}

/** 내가 직접 로그아웃하는 중인지 (그때는 "로그인이 풀렸어요" 안내를 띄우지 않아요). */
export let loggingOut = false;
export async function logout(): Promise<void> {
  loggingOut = true;
  // 로그아웃한 폰으로는 내 알림이 더 오지 않게 (친구 폰에서 잠깐 로그인한 경우 등)
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const sub = await reg?.pushManager?.getSubscription();
    if (sub) { await supabase?.from('push_subscriptions').delete().eq('endpoint', sub.endpoint); await sub.unsubscribe(); }
  } catch { /* 알림이 없거나 못 지워도 로그아웃은 해요 */ }
  try { await supabase?.auth.signOut(); } finally { loggingOut = false; }
}

/** My profile (filled by the login function from 깨사모 회원정보). */
export async function getMe(hash: string): Promise<Member & { role?: string; class_id?: string | null; approved?: boolean; title?: string | null; signup_kind?: 'student' | 'teacher' | null }> {
  if (!supabase) return mock.me(hash);
  // 폰에 저장된 로그인 세션이 없으면(갱신 실패 등) 서버에 물어볼 것도 없이 다시 로그인해야 해요
  const { data: sd } = await supabase.auth.getSession();
  if (!sd.session) throw new SessionExpired('로그인이 풀렸어요. 다시 로그인해 주세요.');
  const { data: u, error: ue } = await supabase.auth.getUser();
  if (ue?.status === 401 || ue?.status === 403 || ue?.name === 'AuthSessionMissingError' || (!ue && !u.user)) throw new SessionExpired('로그인이 풀렸어요. 다시 로그인해 주세요.');
  if (ue) throw new Error('서버에 연결하지 못했어요.');
  const { data, error } = await supabase.from('profiles').select('*').eq('id', u.user!.id).single();
  if (error?.code === 'PGRST116') throw new SessionExpired('회원 정보가 없어요. 다시 로그인해 주세요.');
  if (error || !data) throw new Error('회원 정보를 불러오지 못했어요.');
  return {
    id: data.id, userid: data.userid, username: data.name, sex: data.sex, chid: data.church_id ?? '', churchname: '일산',
    birth: data.birth_md ? `2000-${data.birth_md}` : undefined, avatar: data.avatar ?? undefined,
    role: data.role, class_id: data.class_id, approved: data.approved, title: data.title, signup_kind: data.signup_kind,
  };
}

async function proxy<T>(path: string, body: Record<string, unknown>): Promise<T> {
  return callFunction<T>('jbch', { path, body });
}

/** 31. 토브성경 — every verse of a reading. bCode/eCode are the first/last verse codes (책2+장3+절3),
 * so one call can span chapters (e.g. 출애굽기 11:1-12:21). */
export async function getReading(c: Chapter): Promise<Verse[]> {
  if (!supabase) return mock.chapter(c.book, c.chapter);
  type Row = { code: string; chapter: number | string; paragraph: number | string; sentence: string };
  const segs = c.segments ?? [{ from: [c.chapter, 1] as [number, number], to: [c.chapter, 999] as [number, number] }];
  const key = `bible:${c.book}:${segs.map((s) => `${s.from.join('.')}-${s.to.join('.')}`).join(',')}`;
  try {
    const parts = await Promise.all(segs.map((s) => proxy<{ result?: Row[] } | Row[]>('/in/load_bible.php', { ...segmentCodes(c.book, s), langCode: 'kor' })));
    const verses = parts.flatMap((r) => (Array.isArray(r) ? r : r.result ?? []))
      .map((v) => ({ code: String(v.code), chapter: Number(v.chapter), paragraph: Number(v.paragraph), sentence: v.sentence }));
    try { localStorage.setItem(key, JSON.stringify(verses)); } catch { /* storage full or blocked */ }
    return verses;
  } catch (e) {
    // Offline: fall back to the copy saved the last time this reading was opened or prefetched.
    try { const saved = localStorage.getItem(key); if (saved) return JSON.parse(saved) as Verse[]; } catch { /* ignore */ }
    console.warn('Bible fetch failed', e);
    throw new Error('인터넷에 연결되지 않았어요. 연결되면 다시 열어 주세요.');
  }
}

// ---------------------------------------------------------------- 성경 검색

export interface SearchHit { code: string; book: number; chapter: number; paragraph: number; sentence: string; bookName: string }

/** 토브성경 본문 검색. 흔한 단어는 수천 구절이라 화면에서 나눠 보여 줘요. */
export async function searchBible(keyword: string): Promise<SearchHit[]> {
  const q = keyword.trim();
  if (!q) return [];
  if (!supabase) return mock.searchBible(q);
  type Row = { code: string; book: string; chapter: string; paragraph: string; sentence: string; bookname: string };
  const r = await proxy<{ result?: Row[] } | Row[]>('/in/load_bible.php', { keyword: q, langCode: 'kor' });
  const rows = Array.isArray(r) ? r : r.result ?? [];
  return rows.map((v) => ({ code: String(v.code), book: Number(v.book), chapter: Number(v.chapter), paragraph: Number(v.paragraph), sentence: v.sentence, bookName: BOOK_NAMES[Number(v.book) - 1] ?? v.bookname }));
}

// ---------------------------------------------------------------- 말씀 영상 (선교회 "궁금해요")

/** 선교회 홈페이지 "궁금해요"의 질문·답변 영상 중 이 장을 다룬 것. */
export interface ChapterVideo { id: string; title: string; speaker: string; thumb: string; url: string; chapter: number }

const unescape = (t: string) => t.replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/** 읽기에 들어 있는 장들 (예: 역대하 5:1-6:11 → [5, 6]). */
export function chaptersOf(c: Chapter): number[] {
  const out: number[] = [];
  for (const s of c.segments ?? [{ from: [c.chapter, 1], to: [c.chapter, 999] }]) for (let ch = s.from[0]; ch <= s.to[0]; ch++) if (!out.includes(ch)) out.push(ch);
  return out;
}

type FaqPost = { psId: number | string; title: string; tags?: string; speaker?: string; openlevel?: number | string; video?: { type: string; live?: boolean; id: string; uri: string; thumb: string } | null };
const VIDEO_TTL = 24 * 3600e3;

/** 태그나 제목에 "마태복음18장", "시편109편"처럼 그 장이 붙은 영상만 (하루 동안 이 기기에 저장해 둬요). */
export async function chapterVideos(c: Chapter): Promise<ChapterVideo[]> {
  const name = c.bookName ?? '';
  if (!name) return [];
  if (!supabase) return mock.videosFor(c.book, chaptersOf(c));
  const key = `videos:${c.book}:${chaptersOf(c).join(',')}`;
  try { const saved = JSON.parse(localStorage.getItem(key) ?? 'null'); if (saved && Date.now() - saved.at < VIDEO_TTL) return saved.list; } catch { /* ignore */ }
  const unit = c.book === 19 ? '편' : '장';
  const lists = await Promise.all(chaptersOf(c).map(async (ch) => {
    const r = await proxy<{ posts?: FaqPost[] }>('/in/jbch_faq_post_json.php', { keyword: `${name}${ch}${unit}`, only_video: 1, length: 20 });
    const re = new RegExp(`${name}\\s*${ch}\\s*(장|편)`);
    return (r.posts ?? [])
      .filter((p) => p.video?.type === 'youtube' && String(p.openlevel ?? 0) === '0' && re.test(`${p.tags ?? ''} ${p.title}`))
      .map((p): ChapterVideo => ({ id: String(p.psId), title: unescape(p.title), speaker: p.speaker ?? '', thumb: p.video!.thumb, url: p.video!.uri, chapter: ch }));
  }));
  const seen = new Set<string>();
  const list = lists.flat().filter((v) => (seen.has(v.id) ? false : (seen.add(v.id), true)));
  try { localStorage.setItem(key, JSON.stringify({ at: Date.now(), list })); } catch { /* storage full */ }
  return list;
}

/** Fetch and save today's readings in the background so they can be read offline later. */
export function prefetchReadings(chapters: Chapter[]): void {
  if (!supabase || !navigator.onLine) return;
  for (const c of chapters) void getReading(c).catch(() => undefined);
}
