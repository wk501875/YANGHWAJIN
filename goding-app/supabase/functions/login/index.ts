// 깨사모 login → Supabase session.
//
// 1. /in/login.php with the user's 깨사모 id + password → hash
// 2. /in/member_json.php → name, sex, church, birth, avatar
// 3. Only 일산교회 members get in (ALLOWED_CHURCH_ID secret; unset = allow all while testing)
// 4. Create or update the Supabase user + profile, keep the hash server-side, return a session.
// The password is never stored.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { cors, jbch, json } from '../_shared/jbch.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const emailOf = (userid: string) => `${userid.toLowerCase()}@kkaesamo.goding`;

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

    // Find or create the auth user.
    const email = emailOf(m.userid);
    let userId: string | undefined;
    const { data: existing } = await admin.from('profiles').select('id').eq('userid', m.userid).maybeSingle();
    if (existing) userId = existing.id;
    else {
      const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true, user_metadata: { userid: m.userid } });
      if (error) throw error;
      userId = data.user.id;
    }

    const sex = String(m.sex || m.sexori).includes('자') ? '자매' : '형제';
    const profile = {
      id: userId,
      userid: m.userid,
      name: m.username,
      sex,
      church_id: String(m.chid ?? ''),
      birth_md: typeof m.birth === 'string' && m.birth.length >= 10 ? m.birth.slice(5, 10) : null,
      avatar: m.avatar ?? null,
    };
    const { error: pe } = await admin.from('profiles').upsert(profile, { onConflict: 'id' });
    if (pe) throw pe;
    await admin.from('private_hashes').upsert({ user_id: userId, hash, updated_at: new Date().toISOString() });

    // Mint a session: magic-link token verified server-side.
    const { data: link, error: le } = await admin.auth.admin.generateLink({ type: 'magiclink', email });
    if (le) throw le;
    const { data: sess, error: se } = await admin.auth.verifyOtp({ type: 'magiclink', token_hash: link.properties.hashed_token });
    if (se || !sess.session) throw se ?? new Error('no session');

    return json({ status: 'ok', session: { access_token: sess.session.access_token, refresh_token: sess.session.refresh_token } });
  } catch (e) {
    console.error(e);
    return json({ status: 'error', result: '로그인 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.' }, 500);
  }
});
