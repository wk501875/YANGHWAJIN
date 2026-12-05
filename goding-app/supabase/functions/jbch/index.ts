// Read-only proxy for public 깨사모 endpoints (no login hash). The browser calls
// POST /functions/v1/jbch { path, body } and this adds dev_name + tokenId.
import { cors, jbch, json } from '../_shared/jbch.ts';

const ALLOW = new Set([
  '/in/load_bible.php',        // 토브성경
  '/ex/church_schedule.php',   // 교회·부서 일정 (고등부 달력)
  '/ex/bible_memory.php',      // 주암송
  '/ex/bible_seminar.php',     // 성경강연회 일정
  '/ex/sche_seminar.php',      // 집회·선교 일정
  '/ex/church.php',            // 교회 목록 (chId 찾기)
  '/ex/church_meeting.php',    // 정기모임
  '/ex/church_notice.php',     // 공지사항
  '/in/load_category_board.php', // 게시판 목록 (교제록 게시판 ID 찾기)
  '/in/jbch_faq_menu_json.php',  // 궁금해요(선교회 Q&A 영상) 메뉴
  '/in/jbch_faq_tag_json.php',   // 궁금해요 태그
  '/in/jbch_faq_post_json.php',  // 궁금해요 게시물 (영상 정보 포함)
]);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ status: 'error', result: 'POST only' }, 405);
  try {
    const { path, body } = await req.json();
    if (!ALLOW.has(path)) return json({ status: 'error', result: 'not allowed' }, 403);
    // Never let the client override our credentials.
    const { dev_name: _d, tokenId: _t, ...rest } = (body ?? {}) as Record<string, unknown>;
    return json(await jbch(path, rest));
  } catch (e) {
    return json({ status: 'error', result: String(e instanceof Error ? e.message : e) }, 500);
  }
});
