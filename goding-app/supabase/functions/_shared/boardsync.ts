// Keeps 교제록 comments in step with the 깨사모 board (see migration 0008).
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.45.4';
import { jbch } from './jbch.ts';
import { addComment, delComment, hashOf, listComments, type JbchComment } from './board.ts';

/** "2026-12-03 08:38:49" is Korea time. */
export const kstToIso = (s: string) => new Date(`${s.trim().replace(' ', 'T')}+09:00`).toISOString();

/** True unless 깨사모 clearly says the comment is gone. Errors count as "still there" so nothing is deleted by mistake. */
export async function commentExists(uid: number): Promise<boolean> {
  // deno-lint-ignore no-explicit-any
  const r: any = await jbch('/in/load_boardb_comment.php', { uid: String(uid) });
  if (Array.isArray(r)) return r.length > 0;
  if (r?.status === 'not') return false;
  return true;
}

interface Known { id: string; jbch_uid: number | null; author: string | null; body: string; jbch_state: string | null }

/** Copy 깨사모 comments the app doesn't have, link the app's own just-pushed ones, and drop ones deleted on 깨사모. */
// deno-lint-ignore no-explicit-any
export async function applyComments(admin: SupabaseClient, post: any, list: JbchComment[], now = Date.now()) {
  const { data: rows } = await admin.from('comments').select('id, jbch_uid, author, body, jbch_state').eq('post_id', post.id);
  const known = (rows ?? []) as Known[];
  const byUid = new Set(known.filter((k) => k.jbch_uid).map((k) => Number(k.jbch_uid)));
  const ids = [...new Set(list.map((c) => c.userid).filter(Boolean))];
  const { data: profs } = ids.length ? await admin.from('profiles').select('id, userid').in('userid', ids) : { data: [] };
  const profileOf = new Map((profs ?? []).map((p: { id: string; userid: string }) => [p.userid, p.id]));
  let imported = 0, linked = 0, removed = 0;

  for (const c of list) {
    if (byUid.has(c.uid)) continue;
    const text = c.comment.trim();
    if (!text) continue;
    const created = c.created ? kstToIso(c.created) : new Date(now).toISOString();
    if (now - Date.parse(created) < 15000) continue; // might be a comment the app is pushing right now; next round
    const who = profileOf.get(c.userid) ?? null;
    if (who) {
      const mine = known.find((k) => !k.jbch_uid && k.author === who && k.body.trim() === text && k.jbch_state !== 'ok');
      if (mine) {
        const { error } = await admin.from('comments').update({ jbch_uid: c.uid, jbch_state: 'ok' }).eq('id', mine.id);
        if (!error) { mine.jbch_uid = c.uid; linked++; }
        continue;
      }
    }
    const { error } = await admin.from('comments').insert({
      post_id: post.id, author: who, ext_userid: who ? null : c.userid, ext_name: who ? null : (c.username || c.userid || '깨사모 회원'),
      body: text.slice(0, 1000), created_at: created, jbch_uid: c.uid, jbch_state: 'ok',
    });
    if (!error) imported++;
  }

  // Deleted on 깨사모 → delete here too, but only after asking about that one comment (never from a partial list).
  const present = new Set(list.map((c) => c.uid));
  for (const k of known.filter((x) => x.jbch_uid && !present.has(Number(x.jbch_uid))).slice(0, 20)) {
    if (!(await commentExists(Number(k.jbch_uid)))) {
      await admin.from('comments').delete().eq('id', k.id);
      removed++;
    }
  }
  return { imported, linked, removed };
}

/** Send one app comment to 깨사모 under its author's own name. Returns the 깨사모 uid, or null with a reason. */
// deno-lint-ignore no-explicit-any
export async function pushComment(admin: SupabaseClient, comment: any, post: any): Promise<{ uid: number | null; why?: string }> {
  if (comment.jbch_uid) return { uid: Number(comment.jbch_uid) };
  if (!comment.author || !post.jbch_post_uid) return { uid: null, why: 'not applicable' };
  const hash = await hashOf(admin, comment.author);
  if (!hash) { await admin.from('comments').update({ jbch_state: 'failed' }).eq('id', comment.id); return { uid: null, why: 'no login' }; }
  await admin.from('comments').update({ jbch_state: 'pending' }).eq('id', comment.id);
  try {
    const uid = await addComment(hash, Number(post.jbch_post_uid), comment.body);
    if (!uid) throw new Error('no uid');
    // A pull may have copied this comment back before we stored its uid: keep one row.
    await admin.from('comments').delete().eq('jbch_uid', uid).neq('id', comment.id);
    await admin.from('comments').update({ jbch_uid: uid, jbch_state: 'ok' }).eq('id', comment.id);
    return { uid };
  } catch (e) {
    console.error('pushComment failed', e instanceof Error ? e.message : e);
    await admin.from('comments').update({ jbch_state: 'failed' }).eq('id', comment.id);
    return { uid: null, why: 'failed' };
  }
}

/** Remove a comment on 깨사모 (with its author's login) and here. If 깨사모 can't be reached, hide it here instead so it isn't copied back. */
// deno-lint-ignore no-explicit-any
export async function removeComment(admin: SupabaseClient, comment: any, post: any): Promise<'deleted' | 'hidden'> {
  if (comment.jbch_uid && post?.jbch_post_uid) {
    let gone = false;
    try {
      const hash = comment.author ? await hashOf(admin, comment.author) : null;
      if (hash) { await delComment(hash, Number(post.jbch_post_uid), Number(comment.jbch_uid)); gone = true; }
    } catch (e) { console.error('removeComment failed', e instanceof Error ? e.message : e); }
    if (!gone) gone = !(await commentExists(Number(comment.jbch_uid)));
    if (!gone) { await admin.from('comments').update({ hidden: true }).eq('id', comment.id); return 'hidden'; }
  }
  await admin.from('comments').delete().eq('id', comment.id);
  return 'deleted';
}

/** One post: copy new comments in, then retry anything the app couldn't send. */
// deno-lint-ignore no-explicit-any
export async function syncPost(admin: SupabaseClient, post: any) {
  await admin.from('posts').update({ jbch_synced_at: new Date().toISOString() }).eq('id', post.id);
  const r = await applyComments(admin, post, await listComments(Number(post.jbch_post_uid)));
  const { data: unsent } = await admin.from('comments').select('*').eq('post_id', post.id).is('jbch_uid', null).not('author', 'is', null)
    .or('jbch_state.is.null,jbch_state.eq.failed').gt('created_at', new Date(Date.now() - 14 * 86400000).toISOString());
  let pushed = 0;
  for (const c of unsent ?? []) if ((await pushComment(admin, c, post)).uid) pushed++;
  return { ...r, pushed };
}
