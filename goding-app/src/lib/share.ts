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
  for (const ch of text) {
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = ch.trimStart();
    } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

export async function verseCard(text: string, ref: string, footer: string): Promise<Blob> {
  const W = 1080, H = 1350;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f2f4f6';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(60, 60, W - 120, H - 120, 56);
  ctx.fill();
  // Longer passages get smaller type so they always fit the card.
  const size = text.length <= 110 ? 60 : text.length <= 220 ? 50 : text.length <= 380 ? 42 : text.length <= 560 ? 35 : 30;
  await document.fonts?.load?.(`600 ${size}px "Pretendard Variable"`).catch(() => undefined);
  ctx.fillStyle = '#191f28';
  ctx.font = `600 ${size}px "Pretendard Variable", Pretendard, sans-serif`;
  const lines = wrap(ctx, text, W - 240);
  const lh = Math.round(size * 1.75);
  let y = H / 2 - (lines.length * lh) / 2 + 40;
  for (const l of lines) { ctx.fillText(l, 120, y); y += lh; }
  ctx.font = '700 40px "Pretendard Variable", Pretendard, sans-serif';
  ctx.fillStyle = '#1d5fd6';
  ctx.fillText(ref, 120, y + 40);
  ctx.font = '500 32px "Pretendard Variable", Pretendard, sans-serif';
  ctx.fillStyle = '#8b95a1';
  ctx.fillText(footer, 120, H - 130);
  return new Promise((res) => c.toBlob((b) => res(b!), 'image/png'));
}

/** Returns 'shared' | 'copied' | 'failed'. */
export async function shareVerse(text: string, ref: string): Promise<'shared' | 'copied' | 'failed'> {
  const full = `${text}\n(${ref})`;
  try {
    const blob = await verseCard(text, ref, '일산교회 고등부 · 맥체인 성경읽기');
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
