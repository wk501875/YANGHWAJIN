// 깨사모 login → Supabase session.
//
// 1. /in/login.php with the user's 깨사모 id + password → hash
// 2. /in/member_json.php → name, sex, church, birth, avatar
// 3. Only 일산교회 members get in (ALLOWED_CHURCH_ID secret; unset = allow all while testing)
// 4. Create or update the Supabase user + profile, keep the hash server-side, return a session.
// The password is never stored.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { cors, jbch, json } from '../_shared/jbch.ts';
import { ensureAccount, StepError } from '../_shared/account.ts';

// A new client for every use: a client that has signed someone in no longer acts as the server.
const makeClient = () => createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const { userid, password, device } = await req.json();
    if (!userid || !password) return json({ status: 'error', result: '아이디와 비밀번호를 입력해 주세요.' }, 400);

    const login = await jbch('/in/login.php', { Userid: userid, password, device: device || 'Web', output: '1' });
    if (login?.result !== 'ok' || !login?.hash) {
      return json({ status: 'error', result: login?.comment || '아이디나 비밀번호를 확인해 주세요.' }, 401);
    }
    const hash: string = login.hash;

    const me = await jbch('/in/member_json.php', { hash });
    if (me?.status !== 'ok' || !me.result) return json({ status: 'error', result: '깨사모 회원정보를 불러오지 못했어요.' }, 502);
    const m = me.result;

    const allowed = Deno.env.get('ALLOWED_CHURCH_ID');
    if (allowed && String(m.chid) !== allowed) {
      return json({ status: 'error', result: '일산교회 고등부 전용 앱이에요.' }, 403);
    }

    const session = await ensureAccount(makeClient(), makeClient, m, hash);

    return json({ status: 'ok', session });
  } catch (e) {
    console.error('login failed', e instanceof StepError ? e.message : e);
    const code = e instanceof StepError ? ` (오류 코드: ${e.step})` : '';
    return json({ status: 'error', result: `로그인 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.${code}` }, 500);
  }
});
