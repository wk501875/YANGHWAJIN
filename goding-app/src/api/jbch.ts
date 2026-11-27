// 깨사모(선교회) API client.
//
// The tokenId must never reach the browser, so the app never calls https://api.jbch.org directly.
// Every call goes to our own proxy (VITE_API_BASE, e.g. a serverless function) which adds
// dev_name + tokenId and forwards the request. Until the proxy exists, VITE_USE_MOCK=1 (the default)
// serves the fixtures in ./mock.ts.

import type { Member, Verse } from './types';
import * as mock from './mock';

const USE_MOCK = (import.meta.env.VITE_USE_MOCK ?? '1') === '1';
const API_BASE = import.meta.env.VITE_API_BASE ?? '/api/jbch';

export class JbchError extends Error {}

async function post<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new JbchError('선교회 서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.');
  if (data.status === 'error') throw new JbchError(String(data.result ?? data.comment ?? '요청이 거절됐어요.'));
  return data as T;
}

/** 32. 회원 / 로그인 — returns the login hash. (로그인 API는 선교회 승인 후 사용 가능) */
export async function login(userid: string, password: string): Promise<string> {
  if (USE_MOCK) return mock.login(userid, password);
  const device = /iPhone|iPad/.test(navigator.userAgent) ? 'iPhone' : /Android/.test(navigator.userAgent) ? 'Android' : 'Web';
  const r = await post<{ result: string; hash: string; comment?: string }>('/in/login.php', { Userid: userid, password, device, output: '1' });
  if (r.result !== 'ok' || !r.hash) throw new JbchError(r.comment || '아이디나 비밀번호를 확인해 주세요.');
  return r.hash;
}

/** 34. 회원 / 로그아웃 */
export async function logout(hash: string): Promise<void> {
  if (USE_MOCK) return;
  await post('/in/logout.php', { hash });
}

/** 36. 회원정보 / 내 회원정보 — name, sex, church, birth, avatar. */
export async function getMe(hash: string): Promise<Member> {
  if (USE_MOCK) return mock.me(hash);
  const r = await post<{ status: string; result: Member }>('/in/member_json.php', { hash });
  if (r.status !== 'ok' || !r.result) throw new JbchError('회원 정보를 불러오지 못했어요. 다시 로그인해 주세요.');
  return r.result;
}

/** 31. 토브성경 / 성경검색 — one chapter. eCode format to confirm with a live token. */
export async function getChapter(book: number, chapter: number): Promise<Verse[]> {
  if (USE_MOCK) return mock.chapter(book, chapter);
  const r = await post<{ result: Array<{ code: string; paragraph: number; sentence: string }> }>('/in/load_bible.php', {
    bCode: String(book),
    eCode: `${String(book).padStart(2, '0')}${String(chapter).padStart(3, '0')}`,
    langCode: 'kor',
  });
  return (r.result ?? []).map((v) => ({ code: v.code, paragraph: Number(v.paragraph), sentence: v.sentence }));
}

/** 6 + 8. 게시판 첨부 업로드 → 글쓰기. Posts the 교제록 to the 깨사모 중고등부 board as the officer. */
export async function postToBoard(hash: string, boardId: number, subject: string, content: string, files: File[]): Promise<number> {
  if (USE_MOCK) return 5023460;
  const fileId: string[] = [];
  const fileName: string[] = [];
  for (const f of files) {
    const form = new FormData();
    form.append('hash', hash);
    form.append('file', f);
    const res = await fetch(`${API_BASE}/in/boardb_upload_json.php`, { method: 'POST', body: form });
    const up = await res.json();
    if (up.status !== 'ok') throw new JbchError('사진을 올리지 못했어요.');
    fileId.push(up.result.fileId);
    fileName.push(up.result.fileName);
  }
  const r = await post<{ status: string; result: { uid: number } }>('/in/boardb_write_json.php', { hash, boardId, subject, content, fileId, fileName });
  return r.result.uid;
}

export const isMock = USE_MOCK;
