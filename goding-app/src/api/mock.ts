// Example data for development and demos. Names are made up; nothing here is real member data.

import type {
  AnonPrayer, CalendarEvent, ClassGroup, ClassScore, Member, NameCandidate, Person, Post, Suggestion, Verse,
} from './types';

const wait = (ms = 250) => new Promise((r) => setTimeout(r, ms));

export async function login(userid: string, password: string): Promise<string> {
  await wait();
  if (!userid || !password) throw new Error('아이디와 비밀번호를 입력해 주세요.');
  return `mock-hash-${userid}`;
}

export async function me(hash: string): Promise<Member> {
  await wait();
  const userid = hash.replace('mock-hash-', '') || 'demo';
  return { userid, username: '한서준', sex: '형제', chid: '0', churchname: '일산', birth: '2010-03-14' };
}

// 시편 145편 일부 (개역한글). Mock mode returns this for any chapter.
const PSALM_145: Verse[] = [
  [1, '왕이신 나의 하나님이여 내가 주를 높이고 영영히 주의 이름을 송축하리이다'],
  [2, '내가 날마다 주를 송축하며 영영히 주의 이름을 송축하리이다'],
  [3, '여호와는 광대하시니 크게 찬양할 것이라 그의 광대하심을 측량치 못하리로다'],
  [18, '여호와께서는 자기에게 간구하는 모든 자 곧 진실하게 간구하는 모든 자에게 가까이 하시는도다'],
  [19, '저는 자기를 경외하는 자의 소원을 이루시며 또 저희 부르짖음을 들으사 구원하시리로다'],
  [20, '여호와께서 자기를 사랑하는 자는 다 보호하시나 악인은 다 멸하시리로다'],
  [21, '내 입이 여호와의 영예를 말하며 모든 육체가 그 거룩한 이름을 영영히 송축할지로다'],
].map(([n, s]) => ({ code: `19145${String(n).padStart(3, '0')}`, chapter: 145, paragraph: n as number, sentence: s as string }));

export async function chapter(_book: number, _chapter: number): Promise<Verse[]> {
  await wait(150);
  return PSALM_145;
}

export const CLASSES: ClassGroup[] = [
  { id: 'g1mA', name: '고1형제A', members: 8, teacher: '오준호' },
  { id: 'g1mB', name: '고1형제B', members: 10, teacher: '박지훈' },
  { id: 'g1fA', name: '고1자매A', members: 7, teacher: '이은지' },
  { id: 'g2mA', name: '고2형제A', members: 9, teacher: '김도현' },
  { id: 'g2fA', name: '고2자매A', members: 8, teacher: '최수아' },
  { id: 'g3mA', name: '고3형제A', members: 5, teacher: '장민석' },
  { id: 'g3fA', name: '고3자매A', members: 6, teacher: '한예린' },
];

export const SCORES: ClassScore[] = [
  { classId: 'g2fA', avgChapters: 70, avgShares: 15, avgStudyHours: 52, avgBonusHours: 3, avgAttendBonus: 4, participatingRead: 7, participatingStudy: 7, members: 8 },
  { classId: 'g1mB', avgChapters: 90, avgShares: 5, avgStudyHours: 41, avgBonusHours: 1.5, avgAttendBonus: 6, participatingRead: 6, participatingStudy: 7, members: 10 },
  { classId: 'g3mA', avgChapters: 40, avgShares: 10, avgStudyHours: 58, avgBonusHours: 2, avgAttendBonus: 3, participatingRead: 5, participatingStudy: 5, members: 5 },
  { classId: 'g1fA', avgChapters: 55, avgShares: 8, avgStudyHours: 30, avgBonusHours: 0.5, avgAttendBonus: 5, participatingRead: 5, participatingStudy: 5, members: 7 },
  { classId: 'g2mA', avgChapters: 48, avgShares: 6, avgStudyHours: 35, avgBonusHours: 1, avgAttendBonus: 2, participatingRead: 5, participatingStudy: 6, members: 9 },
];

const p = (userid: string, name: string, classId: string, extra: Partial<Person> = {}): Person => ({ userid, name, classId, ...extra });
export const PEOPLE = {
  doyun: p('doyun', '이도윤', 'g1mB'),
  minseo: p('minseo', '정민서', 'g2fA'),
  taeo: p('taeo', '김태오', 'g3mA'),
  yuna: p('yuna', '최유나', 'g1fA'),
  haeun: p('haeun', '윤하은', 'g2fA', { role: 'officer' }),
  jihun: p('jihun', '박지훈', 'g1mB', { role: 'teacher' }),
  seoyeon: p('seoyeon', '박서연', 'g3fA'),
  minjae: p('minjae', '강민재', 'g1mB'),
};

export const STUDYING_NOW: Array<{ who: Person; minutes: number }> = [
  { who: PEOPLE.taeo, minutes: 130 },
  { who: PEOPLE.minseo, minutes: 80 },
  { who: PEOPLE.yuna, minutes: 45 },
  { who: PEOPLE.doyun, minutes: 32 },
];

export const WEEK_STUDY: Array<{ who: Person; hours: number }> = [
  { who: PEOPLE.taeo, hours: 21.5 },
  { who: PEOPLE.minseo, hours: 19 },
  { who: PEOPLE.seoyeon, hours: 15.8 },
  { who: PEOPLE.doyun, hours: 14 },
  { who: PEOPLE.yuna, hours: 11.2 },
];

export const POSTS: Post[] = [
  { id: 'n1', kind: 'notice', by: PEOPLE.jihun, at: '2026-11-26T19:00', title: '12월 겨울 수련회 신청 안내', body: '12월 14일(주일)까지 분반 선생님께 신청해 주세요. 회비와 준비물은 다음 주에 안내할게요.', likes: 12, comments: [] },
  { id: 'n2', kind: 'notice', by: PEOPLE.haeun, at: '2026-11-25T21:10', title: '12월 역할 배정표', body: '기도: 고1형제A · 찬양 인도: 고2자매A · 간식: 고3형제A', likes: 8, comments: [] },
  { id: 'g1', kind: 'gyoje', by: PEOPLE.haeun, at: '2026-11-21T18:00', title: '11/21 토요교제', body: '다윗의 감사 기도를 읽고, 내가 가진 것 중 하나님께 받은 것을 적어 봤어요.', photos: 3, likes: 17,
    gyoje: { date: '2026-11-21', word: '역대상 29:10-13', attend: 23, total: 26, status: 'approved' },
    comments: [{ id: 'c1', by: PEOPLE.minseo, text: '사진 너무 잘 나왔다', at: '2026-11-21T20:00' }] },
  { id: 'c1', kind: 'class', by: PEOPLE.jihun, at: '2026-11-16T15:00', title: '분반 야외 식사', body: '오늘 다 같이 고기 먹었어요. 다음엔 볼링 치러 가자!', photos: 3, likes: 15, comments: [] },
  { id: 'p1', kind: 'prayer', by: PEOPLE.doyun, at: '2026-11-21T18:00', body: '이번 주 수행평가 잘 마무리하게', likes: 0, comments: [], prayer: { source: '11/21 토요교제', count: 9, answered: false } },
  { id: 'p2', kind: 'prayer', by: PEOPLE.minseo, at: '2026-11-21T18:00', body: '할머니 수술이 잘 되도록', likes: 0, comments: [], prayer: { source: '11/21 토요교제', count: 14, answered: true } },
  { id: 'p3', kind: 'prayer', by: PEOPLE.taeo, at: '2026-11-24T22:00', body: '수능 끝나고 진로 결정 잘 하게', likes: 0, comments: [], prayer: { source: '직접 작성', count: 6, answered: false } },
];

export const PENDING_GYOJE: Post = {
  id: 'g2', kind: 'gyoje', by: PEOPLE.haeun, at: '2026-11-28T18:00', title: '11/28 토요교제', photos: 3, likes: 0, comments: [],
  body: '모세보다 크신 예수님을 생각하자는 말씀으로 교제했어요. 조별로 이번 주 감사한 일을 나눴습니다.',
  gyoje: { date: '2026-11-28', word: '히브리서 3:1-6', attend: 21, total: 26, status: 'pending' },
};
export const PENDING_PRAYERS: Array<{ who: Person; text: string }> = [
  { who: p('seojun', '한서준', 'g1mB'), text: '기말고사 준비 성실하게' },
  { who: PEOPLE.yuna, text: '동생과 사이좋게 지내도록' },
];

export const ANON: AnonPrayer[] = [{ id: 'a1', by: PEOPLE.doyun, text: '요즘 친구 관계 때문에 많이 힘들어요', at: '2026-11-26T23:00' }];

export const SUGGESTIONS: Suggestion[] = [
  { id: 's1', title: '수련회 일정표 탭', by: PEOPLE.yuna, status: 'done', likes: 32 },
  { id: 's2', title: '찬양 콘티 보기', by: PEOPLE.taeo, status: 'building', likes: 21 },
  { id: 's3', title: '공부 타이머 배경음', by: PEOPLE.doyun, status: 'review', likes: 15 },
  { id: 's4', title: '1:1 메시지', by: PEOPLE.minjae, status: 'declined', reason: '앱 원칙상 1:1 연결은 만들지 않아요', likes: 3 },
];

export const NAMES: NameCandidate[] = [
  { id: 'nm1', name: '토브', why: '"좋다"는 뜻, 토브성경처럼', by: PEOPLE.minseo, votes: 18 },
  { id: 'nm2', name: '함께걸음', why: '분반이 같이 걷는 느낌', by: PEOPLE.doyun, votes: 12 },
  { id: 'nm3', name: '말씀로그', why: '읽고 공부한 기록이 쌓여서', by: PEOPLE.taeo, votes: 9 },
];

export const EVENTS: CalendarEvent[] = [
  { date: '2026-11-28', title: '토요교제', source: 'app' },
  { date: '2026-11-29', title: '주일 집회', source: 'church' },
  { date: '2026-12-05', title: '토요교제', source: 'app' },
  { date: '2026-12-07', endDate: '2026-12-11', title: '기말고사 기간 (등록 9명)', source: 'app' },
  { date: '2026-12-14', title: '수련회 신청 마감', source: 'app' },
  { date: '2026-12-20', title: '성경강연회', source: 'jbch' },
  { date: '2026-12-26', endDate: '2026-12-28', title: '겨울 수련회', source: 'church' },
];

export const STUDENTS = [
  { who: p('seojun', '한서준', 'g1mB'), sunday: [1, 1, 1, 1], saturday: [1, 1, 1, 1], chapters: 96, hours: 32 },
  { who: PEOPLE.doyun, sunday: [1, 0, 1, 0], saturday: [1, 1, 0, 0], chapters: 40, hours: 10 },
  { who: PEOPLE.minjae, sunday: [1, 1, 0, 0], saturday: [1, 0, 0, 0], chapters: 0, hours: 0 },
  { who: PEOPLE.minseo, sunday: [1, 1, 1, 1], saturday: [1, 1, 1, 1], chapters: 112, hours: 29 },
  { who: PEOPLE.seoyeon, sunday: [1, 1, 1, 0], saturday: [1, 1, 0, 0], chapters: 71, hours: 18 },
];

/** 예시 데이터: 오늘 첫 번째 읽기에만 말씀 영상 하나 (실제로는 선교회 "궁금해요"에서 그 장을 다룬 영상). */
export function videosFor(book: number, chapters: number[]): Array<{ id: string; title: string; speaker: string; thumb: string; url: string; chapter: number }> {
  if (book > 39) return [];
  return [{ id: 'demo', title: '이 장에서 하나님이 하시려는 일은 무엇일까? (예시 영상)', speaker: '예시 강사', thumb: '', url: 'https://www.jbch.org/ko/faq/', chapter: chapters[0] }];
}

/** 예시 데이터: 예시 본문(시편 145편)에서 단어 찾기. */
export function searchBible(q: string) {
  return PSALM_145.filter((v) => v.sentence.includes(q)).map((v) => ({ ...v, book: 19, bookName: '시편' }));
}
