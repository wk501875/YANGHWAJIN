// 교사 게시판 > 누구일까요? : 진행자 한 명의 폰이 판을 관리하고, 나머지 폰은 그 상태를 실시간으로 받아 보여줘요.
// 정답(B)은 질문자에게만 따로 전달되고, 공개 상태에는 "정답 공개" 때까지 들어가지 않아요.

export type Stage = 'idle' | 'secret' | 'cards' | 'reveal' | 'done';

/** 모두에게 보내는 공개 상태 */
export interface Pub {
  rev: number; // 올라가기만 하는 번호 — 더 낮은 번호는 무시해요
  round: number; // 몇 번째 판인지
  host: string; // 진행자
  stage: Stage;
  asker: string | null; // 설명하는 사람
  reveal: string | null; // 정답 공개 후에만 채워져요
  cards: string[]; // 이번 판에 나온 카드
  shown: number; // 지금까지 공개된 선생님 수
  total: number; // 이번 게임 참여 인원
}

/** 질문자 한 명에게만 쓰는 비밀 메시지 */
export interface Secret {
  to: string;
  round: number;
  b: string;
}

export const CARDS = [
  '이 선생님을 동물에 비유하면?',
  '이 선생님을 음식에 비유하면?',
  '이 선생님을 계절에 비유하면?',
  '이 선생님의 첫인상은?',
  '이 선생님이 학생이었다면 어떤 학생이었을 것 같아요?',
  '이 선생님이 교사가 아니라면 어울리는 직업은?',
  '이 선생님과 어울리는 찬양은?',
  '학생들에게 이 선생님은 어떤 선생님일 것 같아요?',
  '이 선생님이 팀에 있어서 든든한 점은?',
  '이 선생님을 한 단어로 말하면?',
  '이 선생님께 꼭 물어보고 싶은 것 하나는?',
];

const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)];

export class WhoHost {
  pub: Pub;
  private bs: string[] = [];
  private cu: string[] = [];
  private b: string | null = null;

  constructor(
    host: string,
    private present: () => string[],
    private emit: (p: Pub) => void,
    private secret: (s: Secret) => void,
  ) {
    this.pub = { rev: Date.now(), round: 0, host, stage: 'idle', asker: null, reveal: null, cards: [], shown: 0, total: 0 };
  }

  private set(patch: Partial<Pub>) {
    this.pub = { ...this.pub, ...patch, rev: this.pub.rev + 1 };
    this.emit(this.pub);
  }

  /** 새 게임 — 참여자 중 한 명이 첫 질문자가 돼요 */
  start(): boolean {
    const ps = this.present();
    if (ps.length < 2) return false;
    this.bs = [];
    this.cu = [];
    this.b = null;
    this.set({ asker: pick(ps), round: this.pub.round, total: ps.length, shown: 0 });
    this.pickB();
    return true;
  }

  private pickB() {
    const asker = this.pub.asker;
    if (!asker) return;
    const pool = this.present().filter((id) => id !== asker && !this.bs.includes(id));
    if (!pool.length) {
      this.b = null;
      this.set({ stage: 'done', reveal: null, cards: [], shown: this.bs.length });
      return;
    }
    const b = pick(pool);
    this.b = b;
    this.bs.push(b);
    this.set({ stage: 'secret', round: this.pub.round + 1, cards: [], reveal: null, shown: this.bs.length - 1 });
    this.secret({ to: asker, round: this.pub.round, b });
  }

  /** 다음 카드 */
  card() {
    if (this.pub.stage !== 'secret' && this.pub.stage !== 'cards') return;
    let left = CARDS.filter((q) => !this.cu.includes(q));
    if (!left.length) { this.cu = []; left = CARDS; }
    const q = pick(left);
    this.cu.push(q);
    this.set({ stage: 'cards', cards: [...this.pub.cards, q] });
  }

  reveal() {
    if (this.pub.stage !== 'cards' || !this.b) return;
    this.set({ stage: 'reveal', reveal: this.b, shown: this.bs.length });
  }

  /** 다음 판 — 방금 공개된 선생님이 질문자가 돼요 */
  next() {
    if (this.pub.stage !== 'reveal' || !this.b) return;
    this.set({ asker: this.b });
    this.pickB();
  }

  reset() {
    this.bs = [];
    this.cu = [];
    this.b = null;
    this.set({ stage: 'idle', asker: null, reveal: null, cards: [], shown: 0, total: 0 });
  }

  /** 새로 들어온 사람에게 지금 상태를 다시 보내요 */
  resend() {
    this.emit(this.pub);
    const asker = this.pub.asker;
    if (asker && this.b && (this.pub.stage === 'secret' || this.pub.stage === 'cards')) {
      this.secret({ to: asker, round: this.pub.round, b: this.b });
    }
  }
}
