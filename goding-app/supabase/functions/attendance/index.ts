// 출석부(구글 시트) 연동 — 선생님만.
//  { action: 'read', months: ['2026-11', '2026-12'] } → { configured, months: { '2026-12': [{ name, cls, sat: {날짜: bool}, sun: {...} }] } }
//  { action: 'push', postId }                         → 승인된 교제록 참석자를 출석부에 다시 표시
//  { action: 'sync' }                                 → 이번 달·지난달 출석을 attendance_marks로 옮김 (말씀왕 출석 보너스용).
//                                                       매시간 cron이 x-push-secret로 부르고, 선생님도 부를 수 있음.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { cors, json } from '../_shared/jbch.ts';
import { callSheet, markGyoje, sheetConfigured } from '../_shared/sheet.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

type SheetStudent = { name: string; cls: string; sat: Record<string, boolean>; sun: Record<string, boolean> };

/** KST 기준 이번 달과 지난달 ('YYYY-MM') */
function recentMonths(): string[] {
  const d = new Date(Date.now() + 9 * 3600e3); const y = d.getUTCFullYear(), m = d.getUTCMonth() + 1;
  const ym = (yy: number, mm: number) => `${yy}-${String(mm).padStart(2, '0')}`;
  return [m === 1 ? ym(y - 1, 12) : ym(y, m - 1), ym(y, m)];
}

/** 출석부 → attendance_marks. 출석부에서 읽은 달만 통째로 바꾼다 (탭이 없거나 읽기에 실패한 달은 그대로 둔다). */
async function syncMarks(): Promise<{ configured: boolean; months?: Record<string, number>; skipped?: string[]; why?: string }> {
  if (!sheetConfigured()) return { configured: false };
  const months = recentMonths();
  let d: { months: Record<string, SheetStudent[]> };
  try { d = await callSheet({ action: 'read', months }); } catch (e) { return { configured: true, why: e instanceof Error ? e.message : String(e) }; }
  const { data: cls } = await admin.from('classes').select('id, name');
  const idOf = (name: string) => (cls ?? []).find((c) => c.name === name)?.id;
  const done: Record<string, number> = {}; const skipped: string[] = [];
  for (const ym of months) {
    const list = d.months?.[ym];
    if (!list) { skipped.push(ym); continue; }
    const rows: Array<{ day: string; kind: 'sat' | 'sun'; name: string; class_id: string }> = [];
    for (const s of list) {
      const classId = idOf(s.cls); if (!classId) continue;
      for (const kind of ['sat', 'sun'] as const) for (const [day, on] of Object.entries(s[kind] ?? {})) if (on && day.startsWith(ym)) rows.push({ day, kind, name: s.name, class_id: classId });
    }
    const [y, m] = ym.split('-').map(Number);
    const start = `${ym}-01`, stop = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
    const del = await admin.from('attendance_marks').delete().gte('day', start).lt('day', stop);
    if (del.error) throw del.error;
    if (rows.length) { const ins = await admin.from('attendance_marks').insert(rows); if (ins.error) throw ins.error; }
    done[ym] = rows.length;
  }
  return { configured: true, months: done, skipped };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const body = await req.json();
    const system = !!Deno.env.get('PUSH_SECRET') && req.headers.get('x-push-secret') === Deno.env.get('PUSH_SECRET');
    if (system && body.action === 'sync') return json({ status: 'ok', ...(await syncMarks()) });
    const jwt = req.headers.get('Authorization')?.replace('Bearer ', '') ?? '';
    const { data: who } = await admin.auth.getUser(jwt);
    if (!who.user) return json({ status: 'error', result: '다시 로그인해 주세요.' }, 401);
    const { data: me } = await admin.from('profiles').select('role, approved').eq('id', who.user.id).single();
    if (!me?.approved || !['teacher', 'admin'].includes(me.role)) return json({ status: 'error', result: '선생님만 볼 수 있어요.' }, 403);
    if (body.action === 'sync') return json({ status: 'ok', ...(await syncMarks()) });

    if (body.action === 'read') {
      if (!sheetConfigured()) return json({ status: 'ok', configured: false, months: {} });
      const months = (Array.isArray(body.months) ? body.months : []).filter((m: unknown) => typeof m === 'string' && /^\d{4}-\d{2}$/.test(m)).slice(0, 3);
      try {
        const d = await callSheet<{ months: Record<string, unknown> }>({ action: 'read', months });
        return json({ status: 'ok', configured: true, months: d.months });
      } catch (e) {
        return json({ status: 'ok', configured: true, months: {}, why: e instanceof Error ? e.message : String(e) });
      }
    }
    if (body.action === 'push') {
      const { data: post } = await admin.from('posts').select('id, gyoje_status, gyoje_date, gyoje_attendees, gyoje_attendee_names').eq('id', body.postId).eq('kind', 'gyoje').single();
      if (!post) return json({ status: 'error', result: '교제록을 찾지 못했어요.' }, 404);
      if (post.gyoje_status !== 'approved') return json({ status: 'error', result: '승인된 교제록만 출석부에 반영해요.' }, 400);
      return json({ status: 'ok', sheet: await markGyoje(admin, post) });
    }
    return json({ status: 'error', result: '알 수 없는 요청이에요.' }, 400);
  } catch (e) {
    console.error(e);
    return json({ status: 'error', result: '출석부 연동 중 문제가 생겼어요.' }, 500);
  }
});
