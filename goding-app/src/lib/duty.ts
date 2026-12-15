// 학생 임원 당번표: 주일(역할별)과 맥체인(요일별). 교사가 매달 새로 입력해요.
export interface DutyData {
  sunday: Array<{ role: string; names: string[] }>;
  mac: Array<{ day: string; names: string[] }>;
}

export const MAC_DAYS = ['월', '화', '수', '목', '금', '토'];
export const DEFAULT_ROLES = ['공과말씀 전 찬양인도(2곡)', '암송', '토요교제 찬양인도', '반주', '칠판 닦기 및 정돈', '찬양책 배부'];

export function emptyDuty(roles: string[] = DEFAULT_ROLES): DutyData {
  return { sunday: roles.map((role) => ({ role, names: [] })), mac: MAC_DAYS.map((day) => ({ day, names: [] })) };
}

const arr = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean) : []);

/** 저장된 JSON을 안전하게 DutyData로 */
export function normalizeDuty(raw: unknown): DutyData {
  const o = (raw ?? {}) as { sunday?: Array<{ role?: unknown; names?: unknown }>; mac?: Array<{ day?: unknown; names?: unknown }> };
  const sunday = (Array.isArray(o.sunday) ? o.sunday : []).map((r) => ({ role: String(r.role ?? '').trim(), names: arr(r.names) })).filter((r) => r.role);
  const mac = MAC_DAYS.map((day) => ({ day, names: arr((Array.isArray(o.mac) ? o.mac : []).find((m) => m.day === day)?.names) }));
  return { sunday, mac };
}

/** 이름 뒤의 B(형제)·S(자매)·T는 떼고 비교해요 */
export const nameKey = (s: string) => s.trim().replace(/[BbSsTt]$/, '').trim();
export const isMine = (names: string[], me: string) => names.some((n) => nameKey(n) === me.trim());
export const parseNames = (s: string): string[] => s.split(/[,，、\n]/).map((t) => t.trim()).filter(Boolean);

export const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
export function shiftMonth(key: string, delta: number): string {
  const [y, m] = key.split('-').map(Number);
  return monthKey(new Date(y, m - 1 + delta, 1));
}
