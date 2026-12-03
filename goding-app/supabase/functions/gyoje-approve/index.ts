// A teacher approves a pending 토요교제록.
// 1. Mark it approved and turn each 기도부탁 into a prayer post.
// 2. Post it to the 깨사모 중고등부 board under the officer's name (their stored hash), photos first (_shared/board.ts).
// 3. Mark the attendees present in the Google attendance sheet (_shared/sheet.ts). Never clears a cell;
//    a failure is recorded on the post and a teacher can retry from 관리자 홈 (attendance function, action 'push').
// If the officer's hash has expired, the post stays approved in the app and jbch_post_uid stays null,
// so a teacher can retry with { postId, retry: true }.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { cors, json } from '../_shared/jbch.ts';
import { postGyoje } from '../_shared/board.ts';
import { markGyoje } from '../_shared/sheet.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const jwt = req.headers.get('Authorization')?.replace('Bearer ', '') ?? '';
    const { data: who } = await admin.auth.getUser(jwt);
    if (!who.user) return json({ status: 'error', result: '다시 로그인해 주세요.' }, 401);
    const { data: me } = await admin.from('profiles').select('id, role, approved').eq('id', who.user.id).single();
    if (!me?.approved || !['teacher', 'admin'].includes(me.role)) return json({ status: 'error', result: '선생님만 승인할 수 있어요.' }, 403);

    const { postId, retry } = await req.json();
    const { data: post } = await admin.from('posts').select('*').eq('id', postId).eq('kind', 'gyoje').single();
    if (!post) return json({ status: 'error', result: '교제록을 찾지 못했어요.' }, 404);

    // Retry: the 교제록 is already approved but never reached 깨사모 (expired login, outage). Only the posting step runs again.
    if (retry) {
      if (post.gyoje_status !== 'approved') return json({ status: 'error', result: '승인된 교제록만 다시 올릴 수 있어요.' }, 400);
      if (post.jbch_post_uid) return json({ status: 'ok', already: true, jbchPosted: true, jbchUid: post.jbch_post_uid });
      const r = await postGyoje(admin, post);
      return json({ status: 'ok', jbchPosted: r.uid !== null, jbchUid: r.uid, why: r.why });
    }

    if (post.gyoje_status === 'approved') return json({ status: 'ok', already: true, jbchPosted: !!post.jbch_post_uid, jbchUid: post.jbch_post_uid });

    await admin.from('posts').update({ gyoje_status: 'approved' }).eq('id', postId);
    const prayers = (post.gyoje_prayers ?? []) as Array<{ name: string; user_id?: string; text: string }>;
    const label = `${String(post.gyoje_date).slice(5).replace('-', '/')} 토요교제`;
    if (prayers.length) {
      await admin.from('posts').insert(prayers.filter((p) => p.text?.trim()).map((p) => ({
        kind: 'prayer', author: p.user_id ?? post.author, prayer_for: p.name, body: p.text, prayer_source: label,
      })));
    }

    const [r, sheet] = await Promise.all([postGyoje(admin, post), markGyoje(admin, post)]);
    return json({ status: 'ok', jbchPosted: r.uid !== null, jbchUid: r.uid, why: r.why, sheet });
  } catch (e) {
    console.error(e);
    return json({ status: 'error', result: '승인 중 문제가 생겼어요.' }, 500);
  }
});
