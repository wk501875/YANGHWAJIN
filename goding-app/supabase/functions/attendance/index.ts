// 출석부(구글 시트) 연동 — 선생님만.
//  { action: 'read', months: ['2026-11', '2026-12'] } → { configured, months: { '2026-12': [{ name, cls, sat: {날짜: bool}, sun: {...} }] } }
//  { action: 'push', postId }                         → 승인된 교제록 참석자를 출석부에 다시 표시
//  { action: 'sync' }                                 → 이번 달·지난달 출석을 attendance_marks로 옮김 (말씀 랭킹 출석 보너스용).
//                                                       매시간 cron이 x-push-secret로 부르고, 선생님도 부를 수 있음.
//  { action: 'check', date, kind, name, cls, state }  → 출석 체크 화면: 한 학생의 그 날짜 칸을 참석/불참/빈칸으로 (state: 'present'|'absent'|'none', 예전 화면은 present: bool)
//  { action: 'absentRest', date, kind, cls, names }  → 그 반에서 아직 안 적은(빈칸) 학생들을 한꺼번에 불참으로
//  { action: 'absence', dry? }                         → 토요교제나 주일 2번 연속 불참 학생 수를 담임 선생님께 알림.
//                                                       일요일 저녁 cron이 x-push-secret로 부름. dry면 반별 숫자만 돌려줌.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { createLocalJWKSet, createRemoteJWKSet, jwtVerify } from 'npm:jose@5.9.6';
import { cors, json } from '../_shared/jbch.ts';
import { callSheet, markGyoje, sheetConfigured } from '../_shared/sheet.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

type SheetStudent = { name: string; cls: string; sat: Record<string, boolean>; sun: Record<string, boolean> };
const OLD_SCRIPT = '불참 표시는 출석부 스크립트를 새 버전으로 배포한 뒤에 돼요. 관리자에게 배포를 부탁해 주세요.';

/** KST 기준 이번 달과 지난달 ('YYYY-MM') */
function recentMonths(): string[] {
  const d = new Date(Date.now() + 9 * 3600e3); const y = d.getUTCFullYear(), m = d.getUTCMonth() + 1;
  const ym = (yy: number, mm: number) => `${yy}-${String(mm).padStart(2, '0')}`;
  return [m === 1 ? ym(y - 1, 12) : ym(y, m - 1), ym(y, m)];
}

function kstToday(): string { return new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); }

/** 마지막 두 날짜(토요일끼리 또는 주일끼리)를 모두 빠졌는지. 화면의 빨간 점(sheetCounts)과 같은 규칙. */
function missedTwo(list: SheetStudent[]): boolean {
  const merge = (k: 'sat' | 'sun') => Object.assign({}, ...list.map((x) => x[k] ?? {})) as Record<string, boolean>;
  const last2 = (o: Record<string, boolean>) => { const v = Object.keys(o).sort().slice(-2).map((d) => o[d]); return v.length === 2 && !v[0] && !v[1]; };
  return last2(merge('sat')) || last2(merge('sun'));
}

/** 연속 불참 알림: 반마다 학생 수만 담임 선생님께 (이름은 잠금 화면에 안 띄우고 관리자 홈에서만 보여 줌). */
async function absenceAlert(dry: boolean): Promise<{ configured: boolean; classes?: Record<string, number>; notified?: number; already?: boolean; why?: string }> {
  if (!sheetConfigured()) return { configured: false };
  let d: { months: Record<string, SheetStudent[]> };
  try { d = await callSheet({ action: 'read', months: recentMonths() }); } catch (e) { return { configured: true, why: e instanceof Error ? e.message : String(e) }; }
  const byKey = new Map<string, SheetStudent[]>();
  for (const s of Object.values(d.months ?? {}).flat()) { const k = `${s.cls}\u0000${s.name}`; byKey.set(k, [...(byKey.get(k) ?? []), s]); }
  const perClass: Record<string, number> = {};
  for (const list of byKey.values()) if (missedTwo(list)) perClass[list[0].cls] = (perClass[list[0].cls] ?? 0) + 1;
  if (dry) return { configured: true, classes: perClass };
  const run = await admin.from('job_runs').insert({ kind: 'absence', day: kstToday() });
  if (run.error) return { configured: true, classes: perClass, already: true }; // 오늘 이미 보냄
  const { data: cls } = await admin.from('classes').select('id, name');
  const ids = (cls ?? []).filter((c) => perClass[c.name]).map((c) => c.id);
  if (!ids.length) return { configured: true, classes: perClass, notified: 0 };
  const { data: teachers } = await admin.from('profiles').select('id, class_id').eq('approved', true).in('role', ['teacher', 'admin']).in('class_id', ids);
  const rows = (teachers ?? []).map((t) => {
    const n = perClass[(cls ?? []).find((c) => c.id === t.class_id)!.name];
    return { user_id: t.id, kind: 'absence', title: '연속 불참 학생이 있어요', body: `우리 반에 토요교제나 주일을 2번 연속 빠진 학생이 ${n}명 있어요. 관리자 홈에서 확인해 주세요`, link: '/more/admin' };
  });
  if (rows.length) { const ins = await admin.from('notifications').insert(rows); if (ins.error) throw ins.error; }
  return { configured: true, classes: perClass, notified: rows.length };
}

/** 출석 체크 화면에서 한 칸 바꾸기. 출석부에 쓰고, 말씀 랭킹 보너스용 attendance_marks도 바로 맞춘다. */
async function checkOne(body: { date?: unknown; kind?: unknown; name?: unknown; cls?: unknown; present?: unknown; state?: unknown }) {
  const date = String(body.date ?? ''), kind = body.kind === 'sun' ? 'sun' : 'sat', name = String(body.name ?? '').trim(), cls = String(body.cls ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !name) return json({ status: 'error', result: '날짜와 이름이 필요해요.' }, 400);
  if (date > kstToday()) return json({ status: 'error', result: '아직 오지 않은 날은 체크할 수 없어요.' }, 400);
  if (!sheetConfigured()) return json({ status: 'error', result: '출석부 연동 전이에요.' }, 400);
  const state = body.state === 'absent' || body.state === 'none' || body.state === 'present' ? body.state : body.present === false ? 'none' : 'present';
  const present = state === 'present';
  let r: { marked: number; unmatched: string[]; ms?: number; fast?: boolean };
  const t0 = Date.now();
  const clsRow = Promise.resolve(admin.from('classes').select('id').eq('name', cls).maybeSingle()); // 출석부에 쓰는 동안 같이 찾아 둬요 (Promise.resolve로 바로 시작)
  try {
    r = await callSheet({ action: { present: 'mark', absent: 'absent', none: 'unmark' }[state], date, kind, names: [name], classes: cls ? { [name]: cls } : {} });
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    if (state === 'absent' && why.includes('알 수 없는 요청')) return json({ status: 'error', result: OLD_SCRIPT }, 400);
    if (!present && why.includes('알 수 없는 요청')) return json({ status: 'error', result: '출석 취소는 출석부 스크립트를 새 버전으로 배포한 뒤에 돼요. 지금은 출석부에서 직접 지워 주세요.' }, 400);
    return json({ status: 'error', result: why }, 400);
  }
  if (!r.marked) return json({ status: 'error', result: `출석부에서 ${name} 학생을 찾지 못했어요.` }, 400);
  const { data: c } = await clsRow;
  if (c) {
    const row = { day: date, kind, name, class_id: c.id };
    const q = present ? admin.from('attendance_marks').upsert(row, { ignoreDuplicates: true }) : admin.from('attendance_marks').delete().match(row);
    const { error } = await q; if (error) console.error('attendance_marks', error.message);
  }
  return json({ status: 'ok', present, state, timing: { auth: authMs, total: Date.now() - t0, script: r.ms ?? null, fast: !!r.fast } }); // 속도 확인용 (화면에는 안 씀)
}

/** 그 반에서 빈칸인 학생들을 한꺼번에 불참으로 (참석으로 적힌 칸은 그대로). 참석이 바뀌지 않으니 attendance_marks는 그대로. */
async function absentRest(body: { date?: unknown; kind?: unknown; cls?: unknown; names?: unknown }) {
  const date = String(body.date ?? ''), kind = body.kind === 'sun' ? 'sun' : 'sat', cls = String(body.cls ?? '').trim();
  const names = (Array.isArray(body.names) ? body.names : []).map((n) => String(n).trim()).filter(Boolean).slice(0, 60);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !names.length) return json({ status: 'error', result: '날짜와 이름이 필요해요.' }, 400);
  if (date > kstToday()) return json({ status: 'error', result: '아직 오지 않은 날은 체크할 수 없어요.' }, 400);
  if (!sheetConfigured()) return json({ status: 'error', result: '출석부 연동 전이에요.' }, 400);
  try {
    const r = await callSheet<{ changed?: number; unmatched: string[] }>({ action: 'absent', onlyBlank: true, date, kind, names, classes: Object.fromEntries(names.map((n) => [n, cls])) });
    return json({ status: 'ok', changed: r.changed ?? 0, unmatched: r.unmatched });
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    return json({ status: 'error', result: why.includes('알 수 없는 요청') ? OLD_SCRIPT : why }, 400);
  }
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

let authMs = 0; // 속도 확인용

// 로그인 토큰은 공개키로 여기서 바로 확인해요 (매번 로그인 서버에 묻던 0.7초를 아껴요). 키는 한 번 받아 두고 재사용해요.
const AUTH = `${Deno.env.get('SUPABASE_URL')}/auth/v1`;
// 공개키(비밀 아님)를 넣어 두고, 키가 바뀌어 kid가 다르면 그때만 받아 와요 (서버가 새로 켜질 때마다 받으면 느려서).
const LOCAL = createLocalJWKSet({ keys: [{"alg": "ES256", "crv": "P-256", "key_ops": ["verify"], "kid": "ada3eb40-ed74-4db0-b005-7376d7c4588b", "kty": "EC", "use": "sig", "x": "MY8wP3GG1XXsNoGj102F_pujuPZd6B7hrDiPXVg7naA", "y": "7wf4lAfJB6v9kWvG74biCH-lZW7Hn4tm0SdLxykbncA"}] });
const REMOTE = createRemoteJWKSet(new URL(`${AUTH}/.well-known/jwks.json`));
async function userIdOf(jwt: string): Promise<string | null> {
  try {
    const opts = { issuer: AUTH, audience: 'authenticated' };
    const { payload } = await jwtVerify(jwt, LOCAL, opts).catch((e) => (e?.code === 'ERR_JWKS_NO_MATCHING_KEY' ? jwtVerify(jwt, REMOTE, opts) : Promise.reject(e)));
    return typeof payload.sub === 'string' ? payload.sub : null;
  } catch (e) {
    if ((e as { code?: string }).code?.startsWith('ERR_JWT') || (e as { code?: string }).code === 'ERR_JWS_SIGNATURE_VERIFICATION_FAILED') return null; // 만료·위조
    const { data } = await admin.auth.getUser(jwt); // 키를 못 받는 등 다른 문제면 예전처럼 로그인 서버에 물어요
    return data.user?.id ?? null;
  }
}
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const body = await req.json();
    const system = !!Deno.env.get('PUSH_SECRET') && req.headers.get('x-push-secret') === Deno.env.get('PUSH_SECRET');
    if (system && body.action === 'sync') return json({ status: 'ok', ...(await syncMarks()) });
    if (system && body.action === 'absence') return json({ status: 'ok', ...(await absenceAlert(body.dry === true)) });
    const jwt = req.headers.get('Authorization')?.replace('Bearer ', '') ?? '';
    const tA = Date.now();
    const uid = await userIdOf(jwt);
    if (!uid) return json({ status: 'error', result: '다시 로그인해 주세요.' }, 401);
    const { data: me } = await admin.from('profiles').select('role, approved').eq('id', uid).maybeSingle();
    authMs = Date.now() - tA;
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
    if (body.action === 'check') return await checkOne(body);
    if (body.action === 'absentRest') return await absentRest(body);
    if (body.action === 'absence') return json({ status: 'ok', ...(await absenceAlert(true)) }); // 선생님은 미리보기만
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
