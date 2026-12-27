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

/** 말씀 카드 (1080×1350, 흰 카드): 절마다 번호를 붙이고 사이를 띄워요. 줄은 띄어쓰기에서 바꿔요. */
export async function verseCard(verses: CardVerse[], ref: string, footer: string): Promise<Blob> {
  const W = 1080, X = 120, MAXW = W - X * 2, PAD = 200; // PAD: 카드 위아래 여백 + 성경 위치·아래 글 자리
  await document.fonts?.load?.('600 60px "Pretendard Variable"').catch(() => undefined);
  const font = (w: number, px: number) => `${w} ${px}px "Pretendard Variable", Pretendard, sans-serif`;
  const m = document.createElement('canvas').getContext('2d')!;

  // 1350 높이에 들어갈 때까지 글씨를 줄여요 (34px까지). 그래도 길면 그림을 세로로 늘려요. 절 사이는 줄 간격의 절반만큼 더 띄워요.
  let size = 60, blocks: string[][] = [], lh = 0, gap = 0, textH = 0;
  for (; size >= 34; size -= 2) {
    m.font = font(600, size);
    blocks = verses.map((v) => wrap(m, verses.length > 1 ? `${v.n} ${v.text.trim()}` : v.text.trim(), MAXW));
    lh = Math.round(size * 1.7); gap = Math.round(lh * 0.5);
    textH = blocks.reduce((a, b) => a + b.length * lh, 0) + gap * (blocks.length - 1);
    if (textH + 100 <= 1350 - 2 * PAD) break;
  }
  if (size < 34) size = 34;
  const H = Math.max(1350, textH + 100 + 2 * PAD);

  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f2f4f6';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(60, 60, W - 120, H - 120, 56);
  ctx.fill();

  // 본문 + 성경 위치를 세로 가운데에
  let y = Math.round((H - (textH + 100)) / 2) + Math.round(size * 0.8);
  ctx.font = font(600, size);
  ctx.fillStyle = '#191f28';
  for (const b of blocks) {
    for (const l of b) { ctx.fillText(l, X, y); y += lh; }
    y += gap;
  }
  ctx.font = font(700, 40);
  ctx.fillStyle = '#1d5fd6';
  ctx.fillText(ref, X, y - gap + 40);
  ctx.font = font(500, 32);
  ctx.fillStyle = '#8b95a1';
  ctx.fillText(footer, X, H - 130);
  return new Promise((res) => c.toBlob((b) => res(b!), 'image/png'));
}

/** Returns 'shared' | 'copied' | 'failed' | 'cancelled' (the person closed the share sheet). */
export async function shareVerse(verses: CardVerse[], ref: string): Promise<'shared' | 'copied' | 'failed' | 'cancelled'> {
  const full = `${verses.length > 1 ? verses.map((v) => `${v.n} ${v.text}`).join('\n') : verses[0]?.text ?? ''}\n(${ref})`;
  try {
    const blob = await verseCard(verses, ref, '일산교회 고등부 · 맥체인 성경읽기');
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
    if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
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
export async function shareRange(refs: string[], day: Date): Promise<'shared' | 'copied' | 'failed' | 'cancelled'> {
  const text = rangeMessage(refs, day);
  try {
    if (navigator.share) { await navigator.share({ text }); return 'shared'; }
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
  }
  return (await copyText(text)) ? 'copied' : 'failed';
}
