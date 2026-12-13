// 교사 게시판 > 질문 교제: 질문하는 사람이 뽑히면 질문받을 사람도 랜덤으로 뽑고, 답한 사람이 다음 질문자가 돼요.
// 진행자 폰이 판을 관리하고, 나머지 폰은 같은 화면을 실시간으로 받아 봐요.

export interface QPub {
  rev: number; // 올라가기만 하는 번호
  host: string; // 진행자
  stage: 'idle' | 'ask' | 'done';
  asker: string | null; // 질문하는 사람
  target: string | null; // 답하는 사람 (아직 안 뽑았으면 null)
  hint: string; // 질문 힌트
  used: string[]; // 이번 바퀴에서 이미 질문했거나 답한 사람
  hist: Array<[string, string]>; // 질문 → 답
  total: number;
}

// 첫인상 질문은 "누구일까요?"에서 이미 다뤄서 힌트에서는 빼요.
export const QUESTIONS = [
  '평일엔 보통 어떻게 보내세요?',
  '주말 하루는 보통 어떻게 보내세요?',
  '쉬는 날 아무 계획이 없다면 뭐 하고 싶으세요?',
  '아침형이세요, 올빼미형이세요?',
  '자주 듣는 찬양은?',
  '스트레스 풀 때 하는 나만의 방법은?',
  '집에 있는 게 좋으세요, 나가는 게 좋으세요?',
  '요즘 푹 빠진 게 있다면?',
  'MBTI가 뭐예요? 맞는 것 같으세요?',
  'MBTI 말고, 본인을 가장 잘 설명하는 한 단어는?',
  '여행 갈 때 계획형이세요, 즉흥형이세요?',
  '고민이 생기면 혼자 생각하세요, 누군가에게 말하세요?',
  '친해지는 데 시간이 오래 걸리는 편이세요, 금방 친해지는 편이세요?',
  '혼자 있는 시간과 사람 만나는 시간 중 어디서 충전되세요?',
  '약속 시간에 보통 얼마나 일찍 도착하세요?',
  '인생 음식 딱 하나만 고르면?',
  '갑자기 일주일 휴가가 생기면 어디 가고 싶으세요?',
  '무인도에 가져갈 물건 3가지는?',
  '하루만 다른 직업을 체험할 수 있다면?',
  '가장 좋아하는 계절과 그 이유는?',
  '여행 가면 맛집 탐방형, 관광형, 휴식형 중 어느 쪽이세요?',
  '학생 때 어떤 학생이었어요?',
  '어릴 때 꿈은 뭐였어요?',
  '학생 때 좋아했던 과목(또는 싫어했던 과목)은?',
  '고등부 교사를 하게 된 이야기가 있다면?',
  '학생들과 꼭 해보고 싶은 것 하나는?',
  '올해 고등부에서 기대되는 점은?',
  '학생들에게 어떤 선생님으로 기억되고 싶으세요?',
  '교사 하면서 가장 보람 있었던 순간은?',
  '학생들에게 꼭 해주고 싶은 말 한마디는?',
  '고등부 선생님들께 기대하는 것 하나는?',
];

const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)];

export class QnaHost {
  pub: QPub;
  private hints: string[] = [];

  constructor(host: string, private present: () => string[], private emit: (p: QPub) => void) {
    this.pub = { rev: Date.now(), host, stage: 'idle', asker: null, target: null, hint: '', used: [], hist: [], total: 0 };
  }

  private set(patch: Partial<QPub>) {
    this.pub = { ...this.pub, ...patch, rev: this.pub.rev + 1 };
    this.emit(this.pub);
  }

  /** 새 바퀴 — 참여자 중 한 명이 첫 질문자가 돼요 */
  start(): boolean {
    const ps = this.present();
    if (ps.length < 2) return false;
    const asker = pick(ps);
    this.set({ stage: 'ask', asker, target: null, hint: '', used: [asker], hist: [], total: ps.length });
    return true;
  }

  private pool(): string[] {
    return this.present().filter((id) => !this.pub.used.includes(id));
  }

  /** 질문받을 사람 뽑기 */
  draw(cands?: string[]) {
    if (this.pub.stage !== 'ask' || this.pub.target || !this.pub.asker) return;
    const c = cands ?? this.pool();
    if (!c.length) { this.set({ stage: 'done', target: null, hint: '' }); return; }
    const t = pick(c);
    this.set({ target: t, used: [...this.pub.used, t], hist: [...this.pub.hist, [this.pub.asker, t]] });
  }

  /** 답변 끝 — 답한 사람이 다음 질문자가 되고, 바로 새 대상을 뽑아요 */
  next() {
    const t = this.pub.target;
    if (this.pub.stage !== 'ask' || !t) return;
    this.set({ asker: t, target: null, hint: '' });
    this.draw();
  }

  /** 다시 뽑기 (곤란한 경우) */
  reroll() {
    const old = this.pub.target;
    if (this.pub.stage !== 'ask' || !old) return;
    const used = this.pub.used.filter((n) => n !== old);
    const hist = this.pub.hist.slice(0, -1);
    this.set({ target: null, used, hist });
    const c = this.pool().filter((n) => n !== old);
    this.draw(c.length ? c : [old]);
  }

  /** 질문 힌트 */
  giveHint() {
    if (this.pub.stage !== 'ask') return;
    let left = QUESTIONS.filter((q) => !this.hints.includes(q));
    if (!left.length) { this.hints = []; left = QUESTIONS; }
    const q = pick(left);
    this.hints.push(q);
    this.set({ hint: q });
  }

  reset() {
    this.hints = [];
    this.set({ stage: 'idle', asker: null, target: null, hint: '', used: [], hist: [], total: 0 });
  }

  resend() { this.emit(this.pub); }
}
