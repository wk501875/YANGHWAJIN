import type { ClassScore } from '../api/types';

/** 말씀왕 = (1인 평균 읽은 장 수 + 1인 평균 카톡 공유 횟수) × 참여 비율 */
export function wordScore(s: ClassScore): number {
  return (s.avgChapters + s.avgShares) * (s.participatingRead / s.members);
}

/** 열공왕 = 1인 평균 공부 시간 × 참여 비율 */
export function studyScore(s: ClassScore): number {
  return s.avgStudyHours * (s.participatingStudy / s.members);
}

/** What the score would be if one more member took part — shown to nudge the class. */
export function wordScoreWithOneMore(s: ClassScore): number {
  return (s.avgChapters + s.avgShares) * (Math.min(s.members, s.participatingRead + 1) / s.members);
}

/** Ties go to the class with the higher participation ratio. */
export function rank<T extends ClassScore>(list: T[], score: (s: T) => number, part: (s: T) => number): T[] {
  return [...list].sort((a, b) => score(b) - score(a) || part(b) / b.members - part(a) / a.members);
}

export const fmt1 = (n: number) => n.toFixed(1);
