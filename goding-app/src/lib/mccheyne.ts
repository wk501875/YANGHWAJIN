// M'Cheyne reading plan: 4 chapters a day for 365 days, starting 1 January.
//
// TODO(data): load the full 365-day table (public domain) from public/data/mccheyne.json before launch.
// Until then the few sample days below cycle for any date, so screens have realistic content.

import type { Chapter } from '../api/types';

const ch = (ref: string, book: number, chapter: number): Chapter => ({ ref, book, chapter });

const SAMPLE_DAYS: Chapter[][] = [
  [ch('창세기 1장', 1, 1), ch('마태복음 1장', 40, 1), ch('에스라 1장', 15, 1), ch('사도행전 1장', 44, 1)],
  [ch('창세기 2장', 1, 2), ch('마태복음 2장', 40, 2), ch('에스라 2장', 15, 2), ch('사도행전 2장', 44, 2)],
  [ch('역대상 29장', 13, 29), ch('히브리서 3장', 58, 3), ch('아모스 6장', 30, 6), ch('시편 145편', 19, 145)],
];

export function dayOfYear(d: Date): number {
  const start = new Date(d.getFullYear(), 0, 1);
  return Math.floor((d.getTime() - start.getTime()) / 86400000) + 1;
}

export function readingFor(d: Date): Chapter[] {
  return SAMPLE_DAYS[(dayOfYear(d) - 1) % SAMPLE_DAYS.length];
}

export function dateKey(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}
