// 출석부(구글 시트) 연동. 시트에 붙인 Apps Script 웹 앱(apps-script/attendance.gs)을 부른다.
// SHEET_WEBAPP_URL, SHEET_SECRET이 없으면 연동 전으로 보고 아무것도 하지 않는다.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.45.4';

const url = () => Deno.env.get('SHEET_WEBAPP_URL') ?? '';
const secret = () => Deno.env.get('SHEET_SECRET') ?? '';
export const sheetConfigured = () => !!(url() && secret());

/** Apps Script는 302로 결과 주소를 돌려주고, fetch가 GET으로 따라가 결과를 받는다 (기본 동작 그대로 둔다). */
export async function callSheet<T = any>(body: Record<string, unknown>): Promise<T> {
  const r = await fetch(url(), { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...body, secret: secret() }) });
  const text = await r.text();
  let d: any;
  try { d = JSON.parse(text); } catch { throw new Error(`출석부 응답을 읽지 못했어요 (HTTP ${r.status})`); }
  if (!d.ok) throw new Error(d.error ?? '출석부 오류');
  return d as T;
}

export interface SheetMark { ok: boolean; skipped?: boolean; marked?: number; added?: number; unmatched?: string[]; why?: string }

/** 승인된 교제록의 참석자를 그 토요일 칸에 표시한다. 실패해도 던지지 않고 posts에 사유를 남긴다. */
export async function markGyoje(admin: SupabaseClient, post: { id: string; gyoje_date: string | null; gyoje_attendees: string[] | null; gyoje_attendee_names: string[] | null }): Promise<SheetMark> {
  if (!sheetConfigured()) return { ok: false, skipped: true, why: '출석부 연동 전이에요' };
  try {
    if (!post.gyoje_date) throw new Error('교제 날짜가 없어요');
    const names = new Set((post.gyoje_attendee_names ?? []).map((n) => n.trim()).filter(Boolean));
    const classes: Record<string, string> = {};
    const { data: cls } = await admin.from('classes').select('id, name');
    const clsName = (id: string | null) => (cls ?? []).find((c) => c.id === id)?.name;
    if (post.gyoje_attendees?.length) {
      const { data: ps } = await admin.from('profiles').select('name, class_id').in('id', post.gyoje_attendees);
      for (const p of ps ?? []) { names.add(p.name); const c = clsName(p.class_id); if (c) classes[p.name] = c; }
    }
    if (names.size) {
      const { data: rs } = await admin.from('roster').select('name, class_id').in('name', [...names]);
      for (const r of rs ?? []) { const c = clsName(r.class_id); if (c && !classes[r.name]) classes[r.name] = c; }
    }
    const d = await callSheet<{ marked: number; added: number; unmatched: string[] }>({ action: 'mark', date: post.gyoje_date, kind: 'sat', names: [...names], classes });
    const note = d.unmatched.length ? `출석부에서 못 찾은 이름: ${d.unmatched.join(', ')}` : null;
    await admin.from('posts').update({ gyoje_sheet_at: new Date().toISOString(), gyoje_sheet_note: note }).eq('id', post.id);
    return { ok: true, marked: d.marked, added: d.added, unmatched: d.unmatched };
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    await admin.from('posts').update({ gyoje_sheet_note: why }).eq('id', post.id);
    return { ok: false, why };
  }
}
