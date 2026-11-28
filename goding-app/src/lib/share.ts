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
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#ffe1cc');
  g.addColorStop(0.55, '#ffd0bb');
  g.addColorStop(1, '#dfe8ff');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  await document.fonts?.load?.('64px "Gowun Batang"').catch(() => undefined);
  ctx.fillStyle = '#141414';
  ctx.font = '64px "Gowun Batang", serif';
  const lines = wrap(ctx, text, W - 200);
  const lh = 104;
  let y = H / 2 - (lines.length * lh) / 2 + 40;
  for (const l of lines) { ctx.fillText(l, 100, y); y += lh; }
  ctx.font = '600 40px Pretendard, sans-serif';
  ctx.fillStyle = '#3a3a3a';
  ctx.fillText(ref, 100, y + 40);
  ctx.font = '32px Pretendard, sans-serif';
  ctx.fillStyle = '#6b6a66';
  ctx.fillText(footer, 100, H - 90);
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
