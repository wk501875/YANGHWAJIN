// A teacher approves a pending 토요교제록.
// 1. Mark it approved and turn each 기도부탁 into a prayer post.
// 2. Post it to the 깨사모 중고등부 board under the officer's name (their stored hash), photos first.
// 3. TODO(sheet): write 토요교제 참석/불참 into the Google attendance sheet.
// If the officer's hash has expired, the post stays approved in the app and jbch_post_uid stays null,
// so the officer can retry from the app.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { cors, jbch, jbchUpload, json } from '../_shared/jbch.ts';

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

    const { postId } = await req.json();
    const { data: post } = await admin.from('posts').select('*').eq('id', postId).eq('kind', 'gyoje').single();
    if (!post) return json({ status: 'error', result: '교제록을 찾지 못했어요.' }, 404);
    if (post.gyoje_status === 'approved') return json({ status: 'ok', already: true });

    await admin.from('posts').update({ gyoje_status: 'approved' }).eq('id', postId);
    const prayers = (post.gyoje_prayers ?? []) as Array<{ name: string; user_id?: string; text: string }>;
    const label = `${String(post.gyoje_date).slice(5).replace('-', '/')} 토요교제`;
    if (prayers.length) {
      await admin.from('posts').insert(prayers.filter((p) => p.text?.trim()).map((p) => ({
        kind: 'prayer', author: p.user_id ?? post.author, prayer_for: p.name, body: p.text, prayer_source: label,
      })));
    }

    // 깨사모 게시
    let jbchUid: number | null = null;
    const boardId = Number(Deno.env.get('JBCH_GYOJE_BOARD_ID'));
    const { data: h } = await admin.from('private_hashes').select('hash').eq('user_id', post.author).maybeSingle();
    if (boardId && h?.hash) {
      const fileId: string[] = [];
      const fileName: string[] = [];
      for (const path of post.photos as string[]) {
        const { data: blob } = await admin.storage.from('photos').download(path);
        if (!blob) continue;
        const up = await jbchUpload(h.hash, blob, path.split('/').pop() ?? 'photo.jpg');
        if (up.status === 'ok') { fileId.push(up.result.fileId); fileName.push(up.result.fileName); }
      }
      const content = [
        `교제 말씀: ${post.gyoje_word ?? ''}`,
        `참석: ${(post.gyoje_attendees ?? []).length}명`,
        '',
        post.body,
        '',
        prayers.length ? '기도부탁' : '',
        ...prayers.map((p) => `- ${p.name}: ${p.text}`),
      ].join('\n');
      const w = await jbch('/in/boardb_write_json.php', { hash: h.hash, boardId, subject: post.title ?? label, content, fileId, fileName });
      if (w?.status === 'ok') {
        jbchUid = w.result.uid;
        await admin.from('posts').update({ jbch_post_uid: jbchUid }).eq('id', postId);
      }
    }

    return json({ status: 'ok', jbchPosted: jbchUid !== null, jbchUid });
  } catch (e) {
    console.error(e);
    return json({ status: 'error', result: '승인 중 문제가 생겼어요.' }, 500);
  }
});
