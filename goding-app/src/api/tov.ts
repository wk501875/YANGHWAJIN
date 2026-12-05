// 토브성경(bible.jbch.org) 자료: 장 제목, 구절 단어, 설교 링크, 책 개요, 성경사전.
// 선교회 허락을 받아 옮겨 온 정적 JSON이에요 (public/tov/, 만드는 법은 public/tov/README.md).

export type Sermon = { id: number | null; ref: string; title?: string; kind?: string; date?: string; speaker?: string; youtube?: string; video?: string; audio?: string };
export type ChapterNotes = { c: number; title?: string; headings?: Array<{ v: number; text: string }>; tags?: Record<string, string[]>; sermons?: Sermon[] };
export type BookInfo = { book: number; name: string; short: string; testament: string; section: string; chapters: number; guide?: Array<{ title: string; text: string }>; lectures?: Sermon[] };
export type DicWord = { id: number; word: string; eng?: string; eng2?: string; hanja?: string };

const base = `${import.meta.env.BASE_URL}tov/`;
const memo = new Map<string, Promise<unknown>>();

function get<T>(path: string): Promise<T> {
  let p = memo.get(path) as Promise<T> | undefined;
  if (!p) {
    p = fetch(base + path).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<T>; });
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

/** 단어로 사전 찾기: 똑같은 단어(뜻이 여러 개일 수 있어요). */
export async function dicByWord(word: string): Promise<DicWord[]> {
  return (await dicIndex()).filter((w) => w.word === word);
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
