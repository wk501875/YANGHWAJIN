// 교제록 ↔ 깨사모 게시판 댓글 연동.
//  - push   {commentId}: the app just saved a comment on a 교제록 → post it on 깨사모 under the commenter's own name
//  - delete {commentId}: author or a teacher deletes a comment → remove it on 깨사모 too (or hide it here if that fails)
//  - pull   {postId?}:   copy comments written on 깨사모 into the app (members: one post, throttled; database cron: all recent posts)
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { cors, json } from '../_shared/jbch.ts';
import { pushComment, removeComment, syncPost } from '../_shared/boardsync.ts';

const makeAdmin = () => createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const admin = makeAdmin();
  try {
    const system = req.headers.get('x-push-secret') === Deno.env.get('PUSH_SECRET') && !!Deno.env.get('PUSH_SECRET');
    let me: { id: string; role: string } | null = null;
    if (!system) {
      const jwt = req.headers.get('Authorization')?.replace('Bearer ', '') ?? '';
      const { data: who } = await admin.auth.getUser(jwt);
      if (!who.user) return json({ status: 'error', result: '다시 로그인해 주세요.' }, 401);
      const { data } = await admin.from('profiles').select('id, role, approved').eq('id', who.user.id).single();
      if (!data?.approved) return json({ status: 'error', result: '승인된 회원만 쓸 수 있어요.' }, 403);
      me = { id: data.id, role: data.role };
    }
    const staff = system || me?.role === 'teacher' || me?.role === 'admin';
    const b = await req.json();

    if (b.action === 'push' || b.action === 'delete') {
      const { data: c } = await admin.from('comments').select('*').eq('id', b.commentId).maybeSingle();
      if (!c) return json({ status: 'ok', skipped: 'gone' });
      if (!system && c.author !== me!.id && !(b.action === 'delete' && staff)) return json({ status: 'error', result: '내 댓글만 처리할 수 있어요.' }, 403);
      const { data: post } = await admin.from('posts').select('id, kind, jbch_post_uid').eq('id', c.post_id).single();
      if (b.action === 'push') {
        if (post?.kind !== 'gyoje' || !post.jbch_post_uid) return json({ status: 'ok', skipped: 'not synced' });
        const r = await pushComment(admin, c, post);
        return json({ status: 'ok', pushed: r.uid !== null });
      }
      return json({ status: 'ok', result: await removeComment(admin, c, post) });
    }

    if (b.action === 'pull') {
      const now = Date.now();
      let q = admin.from('posts').select('id, jbch_post_uid, jbch_synced_at').eq('kind', 'gyoje').not('jbch_post_uid', 'is', null);
      if (b.postId) q = q.eq('id', b.postId); else q = q.gt('created_at', new Date(now - 30 * 86400000).toISOString());
      const { data: posts } = await q.limit(30);
      let changed = 0;
      for (const p of posts ?? []) {
        // Members' taps are throttled per post; the 5-minute database job always runs.
        if (!system && p.jbch_synced_at && now - Date.parse(p.jbch_synced_at) < 45000) continue;
        try {
          const r = await syncPost(admin, p);
          changed += r.imported + r.removed + r.pushed + r.linked;
        } catch (e) { console.error('sync failed', p.id, e instanceof Error ? e.message : e); }
      }
      return json({ status: 'ok', changed });
    }
    return json({ status: 'error', result: 'unknown action' }, 400);
  } catch (e) {
    console.error('board-sync', e instanceof Error ? e.message : e);
    return json({ status: 'error', result: '깨사모와 맞추는 중 문제가 생겼어요.' }, 500);
  }
});
