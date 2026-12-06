// 토브성경(bible.jbch.org) 자료: 장 제목, 구절 단어, 설교 링크, 책 개요, 성경사전.
// 선교회 허락을 받아 옮겨 온 JSON이에요. 토브성경은 로그인해야 보이는 자료라 Supabase 비공개 보관함 'tov'에 두고,
// 앱에 로그인한 사람만 받아요 (0019_tov_bucket.sql). 형식은 scripts/tov/FORMAT.md.
import { supabase } from './supabase';

export type Sermon = { id: number | null; ref: string; title?: string; kind?: string; date?: string; speaker?: string; youtube?: string; video?: string; audio?: string };
export type ChapterNotes = { c: number; title?: string; headings?: Array<{ v: number; text: string; refs?: Array<{ text: string; code: string }> }>; tags?: Record<string, string[]>; sermons?: Sermon[] };
export type BookInfo = { book: number; name: string; short: string; testament: string; section: string; chapters: number; guide?: Array<{ title: string; text: string }>; lectures?: Sermon[] };
export type DicWord = { id: number; word: string; eng?: string; eng2?: string; hanja?: string; s?: string }; // s: 한 줄 요약

const memo = new Map<string, Promise<unknown>>();
const CACHE = 'tov-v2'; // 자료를 새로 올리면 이름을 바꿔요 (public/sw.js의 TOV도 같이) // 한 번 받은 파일은 기기에 저장해서 다시 받지 않고, 인터넷이 없어도 보여 줘요
const key = (path: string) => `${location.origin}/__tov/${path}`;

async function download(path: string): Promise<string> {
  if (!supabase) { // 개발 모드: 로컬에 둔 자료가 있으면 그걸 써요
    const r = await fetch(`${import.meta.env.BASE_URL}tov/${path}`);
    if (!r.ok) throw new Error(String(r.status));
    return r.text();
  }
  const { data, error } = await supabase.storage.from('tov').download(path);
  if (error || !data) throw new Error(error?.message ?? 'download');
  return data.text();
}

async function load(path: string): Promise<unknown> {
  const c = typeof caches !== 'undefined' ? await caches.open(CACHE).catch(() => null) : null;
  const hit = await c?.match(key(path));
  if (hit) return hit.json();
  const text = await download(path);
  c?.put(key(path), new Response(text, { headers: { 'Content-Type': 'application/json' } })).catch(() => undefined);
  return JSON.parse(text);
}

function get<T>(path: string): Promise<T> {
  let p = memo.get(path) as Promise<T> | undefined;
  if (!p) {
    p = load(path) as Promise<T>;
    p.catch(() => memo.delete(path)); // 실패하면 다음에 다시 받아요
    memo.set(path, p);
  }
  return p;
}

const pad = (n: number, w: number) => String(n).padStart(w, '0');

/** 한 장의 토브성경 자료 (없으면 null). */
export async function chapterNotes(book: number, ch: number): Promise<ChapterNotes | null> {
  const d = await get<{ chapters: ChapterNotes[] }>(`chapters/${pad(book, 2)}.json`);
  return d.chapters.find((x) => x.c === ch) ?? null;
}

export async function bookInfo(book: number): Promise<BookInfo | null> {
  return (await get<BookInfo[]>('books.json')).find((b) => b.book === book) ?? null;
}

export const dicIndex = () => get<DicWord[]>('dic/index.json');

/** 단어로 사전 찾기: 똑같은 단어(뜻이 여러 개일 수 있어요). 없으면 영어 이름이 같거나 그 단어로 시작하는 단어(예: 우상 → 우상숭배). */
export async function dicByWord(word: string): Promise<{ exact: boolean; list: DicWord[] }> {
  const all = await dicIndex();
  const same = all.filter((w) => w.word === word);
  if (same.length) return { exact: true, list: same };
  const low = word.toLowerCase();
  const eng = all.filter((w) => w.eng?.toLowerCase() === low);
  if (eng.length) return { exact: true, list: eng };
  return { exact: false, list: all.filter((w) => w.word.startsWith(word)).slice(0, 3) };
}

export type DicHit = { w: DicWord; count: number; exact: boolean };

/** 구절 아래 단어 → 사전 항목 (dicByWord와 같은 규칙). 사전에 없는 단어는 null이라 보여 주지 않아요. */
export async function dicLookup(): Promise<(word: string) => DicHit | null> {
  const all = await dicIndex();
  const byWord = new Map<string, DicWord[]>(), byEng = new Map<string, DicWord[]>();
  for (const w of all) {
    byWord.set(w.word, [...(byWord.get(w.word) ?? []), w]);
    if (w.eng) byEng.set(w.eng.toLowerCase(), [...(byEng.get(w.eng.toLowerCase()) ?? []), w]);
  }
  const sorted = [...all].sort((x, y) => (x.word < y.word ? -1 : x.word > y.word ? 1 : 0));
  const prefix = (q: string) => { let lo = 0, hi = sorted.length; while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m].word < q) lo = m + 1; else hi = m; } return sorted[lo]?.word.startsWith(q) ? sorted[lo] : null; };
  return (q) => {
    const l = byWord.get(q) ?? byEng.get(q.toLowerCase());
    if (l) return { w: l[0], count: l.length, exact: true };
    const p = prefix(q);
    return p ? { w: p, count: 1, exact: false } : null;
  };
}

export async function dicSearch(q: string): Promise<DicWord[]> {
  const s = q.trim().toLowerCase();
  if (!s) return [];
  const all = await dicIndex();
  const starts = all.filter((w) => w.word.startsWith(s) || w.eng?.toLowerCase().startsWith(s));
  const has = all.filter((w) => !starts.includes(w) && (w.word.includes(s) || w.eng?.toLowerCase().includes(s) || w.hanja?.includes(s)));
  return [...starts, ...has];
}

export async function dicText(id: number): Promise<string> {
  const d = await get<Record<string, string>>(`dic/${pad(Math.floor(id / 100), 3)}.json`);
  return d[String(id)] ?? '';
}

export const sermonUrl = (s: Sermon) => (s.youtube ? `https://youtu.be/${s.youtube}` : s.video ?? s.audio ?? '');
export const sermonThumb = (s: Sermon) => (s.youtube ? `https://img.youtube.com/vi/${s.youtube}/mqdefault.jpg` : '');
