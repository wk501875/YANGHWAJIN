import type { ClassScore } from '../api/types';

/** 토요교제·주일 1회 출석마다 말씀 랭킹 보너스 점수. 서버 0017_attendance_bonus.sql과 같은 값. */
export const ATTEND_POINTS = 2;

/** 말씀 랭킹 = (1인 평균 읽은 장 수 + 1인 평균 카톡 공유 횟수 + 1인 평균 출석 보너스) × 참여 비율 */
export function wordScore(s: ClassScore): number {
  return wordBase(s) * (s.participatingRead / s.members);
}
const wordBase = (s: ClassScore) => s.avgChapters + s.avgShares + (s.avgAttendBonus ?? 0);

/** 목표 시간을 채운 날 하루 0.5시간 보너스, 하루 10분 이상 공부해야 "공부한 날". 서버 0010_study_goal.sql과 같은 값. */
export const GOAL_BONUS_HOURS = 0.5;
export const STUDY_DAY_MIN_SEC = 600;
export const GOAL_CHOICES_SEC = [3600, 5400, 7200, 10800, 14400, 21600];

/** 공부 랭킹 = (1인 평균 공부 시간 + 1인 평균 목표 보너스) × 참여 비율 */
export function studyScore(s: ClassScore): number {
  return (s.avgStudyHours + s.avgBonusHours) * (s.participatingStudy / s.members);
}

/** What the score would be if one more member took part — shown to nudge the class. */
export function wordScoreWithOneMore(s: ClassScore): number {
  return wordBase(s) * (Math.min(s.members, s.participatingRead + 1) / s.members);
}

/** Ties go to the class with the higher participation ratio, then class id (same order as SQL class_ranking). */
export function rank<T extends ClassScore>(list: T[], score: (s: T) => number, part: (s: T) => number): T[] {
  return [...list].sort((a, b) => score(b) - score(a) || part(b) / b.members - part(a) / a.members || (a.classId < b.classId ? -1 : a.classId > b.classId ? 1 : 0));
}

/** 분반 없는 선생님 한 줄 (분반 레이스에는 나오지만 시상은 분반끼리만). */
export const isSolo = (s: ClassScore) => s.classId.startsWith('solo:');
/** 공부 랭킹: 공부 기록이 없는 선생님 한 줄은 빼요 (시범 기간이 끝나면 0이라). */
export const studyRows = <T extends ClassScore>(l: T[]) => l.filter((s) => !isSolo(s) || s.avgStudyHours > 0);

export const fmt1 = (n: number) => n.toFixed(1);
