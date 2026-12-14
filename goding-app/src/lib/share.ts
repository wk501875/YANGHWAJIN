// Sharing a verse. On phones the system share sheet lists 카카오톡; we send a verse-card image
// plus the text. Official Kakao share (Kakao JS SDK) can replace this once an app key is registered.

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  const fits = (t: string) => ctx.measureText(t).width <= maxWidth;
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const test = line ? `${line} ${word}` : word;
    if (fits(test)) { line = test; continue; }
    if (line) lines.push(line);
    line = '';
    // 한 단어가 한 줄보다 길 때만 글자 단위로 나눠요.
    for (const ch of word) { if (!fits(line + ch) && line) { lines.push(line); line = ''; } line += ch; }
  }
  if (line) lines.push(line);
  return lines;
}

export type CardVerse = { n: number | string; text: string };

/** 말씀 카드 (1080×1350): 파란 바탕에 흰 글씨, 절마다 번호를 붙이고 사이를 띄워요. 맨 위 교회 이름, 맨 아래 짧은 줄과 성경 위치. */
export async function verseCard(verses: CardVerse[], ref: string, header: string): Promise<Blob> {
  const W = 1080, X = 110, TOP = 250, FOOT = 240, MAXW = W - X * 2; // FOOT: 본문 아래 줄·성경 위치 자리
  await document.fonts?.load?.('500 52px "Pretendard Variable"').catch(() => undefined);
  const font = (w: number, px: number) => `${w} ${px}px "Pretendard Variable", Pretendard, sans-serif`;
  const m = document.createElement('canvas').getContext('2d')!;

  // 1080×1350에 들어갈 때까지 글씨를 줄여요 (34px까지). 그래도 길면 그림을 세로로 늘려요. 절 사이는 줄 간격의 절반만큼 더 띄워요.
  let size = 56, blocks: string[][] = [], lh = 0, gap = 0, textH = 0;
  for (; size >= 34; size -= 2) {
    m.font = font(500, size);
    blocks = verses.map((v) => wrap(m, `${v.n} ${v.text.trim()}`, MAXW));
    lh = Math.round(size * 1.6); gap = Math.round(lh * 0.5);
    textH = blocks.reduce((a, b) => a + b.length * lh, 0) + gap * (blocks.length - 1);
    if (textH <= 1350 - TOP - FOOT - 60) break;
  }
  if (size < 34) size = 34;
  const H = Math.max(1350, TOP + textH + 60 + FOOT);

  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#1f4a93';
  ctx.fillRect(0, 0, W, H);

  ctx.font = font(600, 34);
  ctx.fillStyle = 'rgba(255,255,255,.72)';
  ctx.fillText(header, X, 140);

  // 짧으면 본문 칸 가운데쯤에 와요.
  const room = H - TOP - FOOT - 60;
  let y = TOP + Math.max(0, Math.round((room - textH) / 3)) + Math.round(size * 0.85);
  ctx.font = font(500, size);
  ctx.fillStyle = '#ffffff';
  for (const b of blocks) {
    for (const l of b) { ctx.fillText(l, X, y); y += lh; }
    y += gap;
  }

  ctx.fillStyle = '#c9d84f';
  ctx.fillRect(X, H - 182, 64, 6);
  ctx.font = font(700, 44);
  ctx.fillStyle = '#f7d6ea';
  ctx.fillText(ref, X, H - 102);
  return new Promise((res) => c.toBlob((b) => res(b!), 'image/png'));
}

/** Returns 'shared' | 'copied' | 'failed'. */
export async function shareVerse(verses: CardVerse[], ref: string): Promise<'shared' | 'copied' | 'failed'> {
  const full = `${verses.length > 1 ? verses.map((v) => `${v.n} ${v.text}`).join('\n') : verses[0]?.text ?? ''}\n(${ref})`;
  try {
    const blob = await verseCard(verses, ref, '일산교회 고등부');
    const file = new File([blob], 'verse.png', { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], text: full });
      return 'shared';
    }
    if (navigator.share) {
      await navigator.share({ text: full });
      return 'shared';
    }
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return 'failed';
  }
  return (await copyText(full)) ? 'copied' : 'failed';
}

/** The message the youth group posts in the KakaoTalk room every day. */
const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
/** "25.7.28(월)" */
export const shortDate = (d: Date) => `${String(d.getFullYear()).slice(2)}.${d.getMonth() + 1}.${d.getDate()}(${DAYS[d.getDay()]})`;

export function rangeMessage(refs: string[], day: Date): string {
  return `✨오늘의 말씀 - ${shortDate(day)}\n\n📖 맥체인 범위\n\n${refs.join('\n')}\n\n마음에 와닿는 구절을 손글씨나 말씀사진으로 함께 나눠주세요👍`;
}

/** Opens the phone's share sheet (pick 카카오톡 and the room); falls back to copying the text. */
export async function shareRange(refs: string[], day: Date): Promise<'shared' | 'copied' | 'failed'> {
  const text = rangeMessage(refs, day);
  try {
    if (navigator.share) { await navigator.share({ text }); return 'shared'; }
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return 'failed';
  }
  return (await copyText(text)) ? 'copied' : 'failed';
}
