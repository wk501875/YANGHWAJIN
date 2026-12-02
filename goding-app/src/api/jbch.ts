// 깨사모(선교회) API, as the app sees it.
//
// The tokenId must never reach the browser, so the app never calls https://api.jbch.org directly:
// - login goes through the Supabase `login` function (returns a Supabase session),
// - public read-only endpoints (토브성경, 일정, 주암송) go through the `jbch` proxy function,
// - 교제록 posting happens server-side in `gyoje-approve`.
// Without Supabase settings the app runs on the example data in ./mock.ts.

import type { Chapter, Member, Verse } from './types';
import { segmentCodes } from '../lib/mccheyne';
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

export async function logout(): Promise<void> {
  await supabase?.auth.signOut();
}

/** My profile (filled by the login function from 깨사모 회원정보). */
export async function getMe(hash: string): Promise<Member & { role?: string; class_id?: string | null; approved?: boolean; title?: string | null; signup_kind?: 'student' | 'teacher' | null }> {
  if (!supabase) return mock.me(hash);
  const { data: u, error: ue } = await supabase.auth.getUser();
  if (ue?.status === 401 || ue?.status === 403 || (!ue && !u.user)) throw new SessionExpired('다시 로그인해 주세요.');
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

/** Fetch and save today's readings in the background so they can be read offline later. */
export function prefetchReadings(chapters: Chapter[]): void {
  if (!supabase || !navigator.onLine) return;
  for (const c of chapters) void getReading(c).catch(() => undefined);
}
