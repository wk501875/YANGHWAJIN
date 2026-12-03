// 출석부(구글 시트) 연동 — 선생님만.
//  { action: 'read', months: ['2026-11', '2026-12'] } → { configured, months: { '2026-12': [{ name, cls, sat: {날짜: bool}, sun: {...} }] } }
//  { action: 'push', postId }                         → 승인된 교제록 참석자를 출석부에 다시 표시
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { cors, json } from '../_shared/jbch.ts';
import { callSheet, markGyoje, sheetConfigured } from '../_shared/sheet.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const jwt = req.headers.get('Authorization')?.replace('Bearer ', '') ?? '';
    const { data: who } = await admin.auth.getUser(jwt);
    if (!who.user) return json({ status: 'error', result: '다시 로그인해 주세요.' }, 401);
    const { data: me } = await admin.from('profiles').select('role, approved').eq('id', who.user.id).single();
    if (!me?.approved || !['teacher', 'admin'].includes(me.role)) return json({ status: 'error', result: '선생님만 볼 수 있어요.' }, 403);

    const body = await req.json();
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
