// M'Cheyne reading plan: 4 readings a day, starting 1 January. Data: ./mccheyne-data.ts (Apache 2.0).

import type { Chapter } from '../api/types';
import { PLAN } from './mccheyne-data';

/** English book name (as in the plan data) → [book number 1..66, Korean name]. */
const BOOKS: Record<string, [number, string]> = {
  Genesis: [1, '창세기'], Exodus: [2, '출애굽기'], Leviticus: [3, '레위기'], Numbers: [4, '민수기'], Deuteronomy: [5, '신명기'],
  Joshua: [6, '여호수아'], Judges: [7, '사사기'], Ruth: [8, '룻기'], '1 Samuel': [9, '사무엘상'], '2 Samuel': [10, '사무엘하'],
  '1 Kings': [11, '열왕기상'], '2 Kings': [12, '열왕기하'], '1 Chronicles': [13, '역대상'], '2 Chronicles': [14, '역대하'],
  Ezra: [15, '에스라'], Nehemiah: [16, '느헤미야'], Esther: [17, '에스더'], Job: [18, '욥기'], Psalms: [19, '시편'],
  Proverbs: [20, '잠언'], Ecclesiastes: [21, '전도서'], 'Song of Songs': [22, '아가'], Isaiah: [23, '이사야'], Jeremiah: [24, '예레미야'],
  Lamentations: [25, '예레미야애가'], Ezekiel: [26, '에스겔'], Daniel: [27, '다니엘'], Hosea: [28, '호세아'], Joel: [29, '요엘'],
  Amos: [30, '아모스'], Obadiah: [31, '오바댜'], Jonah: [32, '요나'], Micah: [33, '미가'], Nahum: [34, '나훔'], Habakkuk: [35, '하박국'],
  Zephaniah: [36, '스바냐'], Haggai: [37, '학개'], Zechariah: [38, '스가랴'], Malachi: [39, '말라기'],
  Matthew: [40, '마태복음'], Mark: [41, '마가복음'], Luke: [42, '누가복음'], John: [43, '요한복음'], Acts: [44, '사도행전'],
  Romans: [45, '로마서'], '1 Corinthians': [46, '고린도전서'], '2 Corinthians': [47, '고린도후서'], Galatians: [48, '갈라디아서'],
  Ephesians: [49, '에베소서'], Philippians: [50, '빌립보서'], Colossians: [51, '골로새서'], '1 Thessalonians': [52, '데살로니가전서'],
  '2 Thessalonians': [53, '데살로니가후서'], '1 Timothy': [54, '디모데전서'], '2 Timothy': [55, '디모데후서'], Titus: [56, '디도서'],
  Philemon: [57, '빌레몬서'], Hebrews: [58, '히브리서'], James: [59, '야고보서'], '1 Peter': [60, '베드로전서'], '2 Peter': [61, '베드로후서'],
  '1 John': [62, '요한일서'], '2 John': [63, '요한이서'], '3 John': [64, '요한삼서'], Jude: [65, '유다서'], Revelation: [66, '요한계시록'],
};

/** 책 번호(1~66) 순서의 한글 이름과 장 수. */
export const BOOK_NAMES: string[] = Object.values(BOOKS).sort((a, b) => a[0] - b[0]).map(([, ko]) => ko);
export const BOOK_CHAPTERS = [50, 40, 27, 36, 34, 24, 21, 4, 31, 24, 22, 25, 29, 36, 10, 13, 10, 42, 150, 31, 12, 8, 66, 52, 5, 48, 12, 14, 3, 9, 1, 4, 7, 3, 3, 3, 2, 14, 4, 28,
  16, 24, 21, 28, 16, 16, 13, 6, 6, 4, 4, 5, 3, 6, 4, 3, 1, 13, 5, 5, 3, 5, 1, 1, 1, 22];
/** 맥체인 읽기표 밖에서 아무 장이나 열 때 (성경 검색 결과 등). */
export function chapterRef(book: number, chapter: number): Chapter {
  const ko = BOOK_NAMES[book - 1] ?? '';
  return { ref: `${ko} ${chapter}${book === 19 ? '편' : '장'}`, book, bookName: ko, chapter, segments: [{ from: [chapter, 1], to: [chapter, 999] }] };
}

/** One contiguous verse range: [chapter, verse] to [chapter, verse]; verse 999 means "to the end of the chapter". */
export interface Segment { from: [number, number]; to: [number, number] }

const code = (book: number, ch: number, v: number) => `${String(book).padStart(2, '0')}${String(ch).padStart(3, '0')}${String(v).padStart(3, '0')}`;
export const segmentCodes = (book: number, s: Segment) => ({ bCode: code(book, ...s.from), eCode: code(book, ...s.to) });

/** "Genesis 9-10" | "Exodus 11:1-12:21" | "Psalms 119:1-24" | "Jeremiah 36,45" → parsed reading. */
export function parseReading(en: string): Chapter {
  const m = en.match(/^(.*?) ([\d:,\-]+)$/);
  if (!m || !BOOKS[m[1]]) throw new Error(`Unknown reading: ${en}`);
  const [book, ko] = BOOKS[m[1]];
  const ref = m[2];
  const segments: Segment[] = ref.split(',').map((part) => {
    const [a, b] = part.split('-');
    const [ac, av] = a.split(':').map(Number);
    const start: [number, number] = [ac, av || 1];
    if (!b) return { from: start, to: [ac, av || 999] };
    if (b.includes(':')) { const [bc, bv] = b.split(':').map(Number); return { from: start, to: [bc, bv] }; }
    return { from: start, to: av ? [ac, Number(b)] : [Number(b), 999] };
  });
  // Korean label: 장 for whole chapters, 편 for Psalms.
  const unit = book === 19 ? '편' : '장';
  const label = ref.includes(':') ? `${ko} ${ref}` : `${ko} ${ref.replace(',', ', ')}${unit}`;
  return { ref: label, book, bookName: ko, chapter: segments[0].from[0], segments };
}

export function dayOfYear(d: Date): number {
  const start = new Date(d.getFullYear(), 0, 1);
  return Math.floor((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - start.getTime()) / 86400000) + 1;
}

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** Plan index 0..364. In leap years 29 February repeats 28 February and later days shift back by one. */
export function planIndex(d: Date): number {
  const n = dayOfYear(d);
  if (isLeap(d.getFullYear()) && n >= 60) return n === 60 ? 58 : n - 2;
  return n - 1;
}

export function readingFor(d: Date): Chapter[] {
  return PLAN[planIndex(d)].map(parseReading);
}

export function dateKey(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export function fromKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}
