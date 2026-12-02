// 깨사모 중고등부 게시판 (the church board the 교제록 is also published to). Every write is done with the
// author's own stored 깨사모 hash, so posts and comments appear under their own name. Hashes are never logged or returned.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.45.4';
import { jbch, jbchUpload } from './jbch.ts';

export const CH_ID = () => Deno.env.get('ALLOWED_CHURCH_ID') ?? '86';
export const BOARD_ID = () => Number(Deno.env.get('JBCH_GYOJE_BOARD_ID'));

/** Failure that carries a message safe to show to a teacher. */
export class BoardError extends Error {}

export async function hashOf(admin: SupabaseClient, userId: string): Promise<string | null> {
  const { data } = await admin.from('private_hashes').select('hash').eq('user_id', userId).maybeSingle();
  return data?.hash ?? null;
}

// deno-lint-ignore no-explicit-any
function ok(r: any, what: string) {
  if (r?.status !== 'ok') throw new BoardError(`${what}: ${typeof r?.result === 'string' ? r.result : r?.raw ?? '응답 없음'}`);
  return r;
}

export async function writePost(hash: string, subject: string, content: string, fileId: string[] = [], fileName: string[] = []): Promise<number> {
  const r = ok(await jbch('/in/boardb_write_json.php', { hash, boardId: BOARD_ID(), subject, content, fileId, fileName }), '깨사모 글쓰기');
  return Number(r.result.uid);
}

export async function deletePost(hash: string, uid: number) {
  return ok(await jbch('/in/boardb_delete_json.php', { hash, uid }), '깨사모 글 삭제');
}

/** Returns the new comment's uid on 깨사모. */
export async function addComment(hash: string, boardUid: number, comment: string): Promise<number> {
  const r = ok(await jbch('/in/boardb_pro_json.php', { hash, mode: 'add_comment', board_uid: String(boardUid), chId: CH_ID(), comment, url: '/board?tab=gyoje' }), '깨사모 댓글');
  return Number(r.uid ?? r.result?.uid);
}

export async function delComment(hash: string, boardUid: number, commentUid: number) {
  return ok(await jbch('/in/boardb_pro_json.php', { hash, mode: 'del_comment', board_uid: String(boardUid), chId: CH_ID(), comment_uid: String(commentUid) }), '깨사모 댓글 삭제');
}

export interface JbchComment { uid: number; userid: string; username: string; comment: string; created: string }
// deno-lint-ignore no-explicit-any
export async function listComments(boardUid: number): Promise<JbchComment[]> {
  // deno-lint-ignore no-explicit-any
  const r: any = await jbch('/in/load_boardb_comment.php', { board_uid: String(boardUid), orderby: 'ASC' });
  const rows = Array.isArray(r?.result) ? r.result : Array.isArray(r?.comments) ? r.comments : Array.isArray(r) ? r : null;
  if (!rows) {
    if (r?.status === 'not' || (r?.status === 'ok' && !r?.result)) return [];
    throw new BoardError(`깨사모 댓글 목록: ${typeof r?.result === 'string' ? r.result : r?.raw ?? '응답 없음'}`);
  }
  return rows.map((x: Record<string, unknown>) => ({ uid: Number(x.uid), userid: String(x.userid ?? ''), username: String(x.username ?? ''), comment: String(x.comment ?? ''), created: String(x.created ?? '') }));
}

// deno-lint-ignore no-explicit-any
export async function readPost(boardUid: number, hash?: string): Promise<any> {
  return await jbch('/in/load_boardb_post.php', { hash, boardId: BOARD_ID(), chId: CH_ID(), use_kind: '1', flag: 1, uid: boardUid });
}

// deno-lint-ignore no-explicit-any
export function gyojeContent(post: any): string {
  const prayers = (post.gyoje_prayers ?? []) as Array<{ name: string; text: string }>;
  // The app fills the names list (it includes students who haven't joined); the id list only has joined members.
  const attend = (post.gyoje_attendee_names ?? post.gyoje_attendees ?? []).length;
  return [
    `교제 말씀: ${post.gyoje_word ?? ''}`,
    `참석: ${attend}명`,
    '',
    post.body,
    ...(prayers.length ? ['', '기도부탁', ...prayers.filter((p) => p.text?.trim()).map((p) => `- ${p.name}: ${p.text}`)] : []),
  ].join('\n');
}

/** Publish an approved 교제록 to the board under the officer's name and remember its uid. Never throws: returns why it didn't. */
// deno-lint-ignore no-explicit-any
export async function postGyoje(admin: SupabaseClient, post: any): Promise<{ uid: number | null; why?: string }> {
  try {
    if (!BOARD_ID()) return { uid: null, why: '게시판 번호가 설정되지 않았어요' };
    const hash = await hashOf(admin, post.author);
    if (!hash) return { uid: null, why: '작성한 임원이 다시 로그인해야 해요' };
    const fileId: string[] = [];
    const fileName: string[] = [];
    for (const path of (post.photos ?? []) as string[]) {
      const { data: blob } = await admin.storage.from('photos').download(path);
      if (!blob) continue;
      const up = await jbchUpload(hash, blob, path.split('/').pop() ?? 'photo.jpg');
      if (up.status === 'ok') { fileId.push(up.result.fileId); fileName.push(up.result.fileName); }
    }
    const label = `${String(post.gyoje_date).slice(5).replace('-', '/')} 토요교제`;
    const uid = await writePost(hash, post.title ?? label, gyojeContent(post), fileId, fileName);
    await admin.from('posts').update({ jbch_post_uid: uid }).eq('id', post.id);
    return { uid };
  } catch (e) {
    console.error('postGyoje failed', e instanceof Error ? e.message : e);
    return { uid: null, why: e instanceof BoardError ? e.message : '깨사모에 연결하지 못했어요' };
  }
}
