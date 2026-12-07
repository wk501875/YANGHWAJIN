// Shapes used across the app. Fields that come from the 깨사모 (jbch) API keep its names.

export type Role = 'student' | 'officer' | 'teacher' | 'admin';

export interface Member {
  id?: string; // app account id (Supabase profile id); mock mode uses userid
  userid: string;
  username: string;
  sex: '형제' | '자매';
  chid: string;
  churchname: string;
  birth?: string; // YYYY-MM-DD, from member_json
  avatar?: string;
}

export interface AppUser extends Member {
  role: Role;
  classId: string | null; // 분반 id; null for 주임·차장
  title?: string; // 직분 shown instead of 분반 (예: 주임, 자매차장)
  approved: boolean;
  signupKind?: 'student' | 'teacher' | null; // what the person said they are when signing up
}

export interface ClassGroup {
  id: string;
  name: string; // 예: 고1형제A
  members: number;
  teacher: string;
}

export interface Chapter {
  ref: string; // 표시용, 예: "시편 119:1-24"
  book: number; // 1~66
  bookName?: string; // 예: 시편
  chapter: number; // first chapter
  segments?: Array<{ from: [number, number]; to: [number, number] }>;
}

export interface Verse {
  code: string; // 책2+장3+절3
  chapter: number;
  paragraph: number;
  sentence: string;
}

export interface ClassScore {
  classId: string; // 분반 없는 선생님은 'solo:<id>' (혼자 한 줄)
  name?: string; // solo일 때 그 선생님 이름
  avgChapters: number;
  avgShares: number;
  avgStudyHours: number;
  avgBonusHours: number; // 목표를 채운 날의 보너스 (1인 평균)
  avgAttendBonus?: number; // 출석 보너스: 토요교제·주일 1회 출석마다 2점 (1인 평균, 구글 출석부 기준)
  participatingRead: number;
  participatingStudy: number;
  members: number;
}

export interface Person {
  userid: string;
  name: string;
  classId: string;
  role?: Role;
  title?: string;
}

export interface Comment {
  id: string;
  by: Person;
  text: string;
  at: string;
  ext?: boolean; // written on 깨사모 by someone who isn't an app member
}

export type BoardKind = 'notice' | 'gyoje' | 'class' | 'prayer';

export interface Post {
  id: string;
  kind: BoardKind;
  by: Person;
  at: string;
  title?: string;
  body: string;
  photos?: number;
  likes: number;
  comments: Comment[];
  // 교제록
  gyoje?: { date: string; word: string; attend: number; total: number; status: 'pending' | 'approved' | 'revise' };
  // 기도제목
  prayer?: { source: string; count: number; answered: boolean };
}

export interface AnonPrayer {
  id: string;
  by: Person; // teachers only
  text: string;
  at: string;
  reply?: string;
}

export interface Suggestion {
  id: string;
  title: string;
  by: Person;
  status: 'new' | 'review' | 'building' | 'done' | 'declined';
  reason?: string;
  likes: number;
}

export interface NameCandidate {
  id: string;
  name: string;
  why: string;
  by: Person;
  votes: number;
}

export interface CalendarEvent {
  date: string; // YYYY-MM-DD
  endDate?: string;
  title: string;
  source: 'church' | 'jbch' | 'app';
}
