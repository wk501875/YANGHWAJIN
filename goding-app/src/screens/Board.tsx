import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { BoardKind } from '../api/types';
import * as data from '../api/data';
import type { BoardPost } from '../api/data';
import { personOf, useApp } from '../store/AppStore';
import { useRemote } from '../lib/useRemote';
import { useDraft } from '../lib/draft';
import { Icon } from '../components/Icon';
import { ConfirmButton, NameTag, Sheet, nameLabel, timeAgo } from '../components/ui';

const TABS: Array<[BoardKind, string]> = [['notice', '공지'], ['gyoje', '교제록'], ['class', '분반 활동'], ['prayer', '기도제목']];

function Photos({ urls, n }: { urls: string[]; n: number }) {
  if (!n) return null;
  return (
    <div className="thumbs" style={{ gridTemplateColumns: `repeat(${Math.min(n, 3)}, minmax(0, 1fr))` }}>
      {Array.from({ length: Math.min(n, 3) }, (_, i) => urls[i]
        ? <img key={i} src={urls[i]} alt={`사진 ${i + 1}`} className="thumb" />
        : <div key={i} className="thumb empty"><Icon name="photo" /></div>)}
    </div>
  );
}

/** Teachers: who has and hasn't read a notice, with a button to remind the rest. */
function ReadSheet({ post, onClose }: { post: BoardPost; onClose: () => void }) {
  const { toast } = useApp();
  const list = useRemote(() => data.noticeReaders(post.id), []);
  const unread = list.data.filter((r) => !r.read);
  const [busy, setBusy] = useState(false);
  return (
    <div className="stack g10">
      <div className="bold">{post.title ?? '공지'} · 읽음 확인</div>
      <div className="small muted">앱에 가입한 학생 기준이에요. {list.loading ? '불러오는 중…' : `${list.data.length - unread.length}/${list.data.length}명이 읽었어요.`}</div>
      {list.error && <div className="small danger">{list.error}</div>}
      {unread.length > 0 && (
        <>
          <div className="tiny muted bold">아직 안 읽은 학생 {unread.length}명</div>
          <div className="scroll-box">
            {unread.map((r) => { const n = nameLabel(r.who); return <div key={r.who.userid} className="list-row"><span className="name">{n.main}</span>{n.sub && <span className="name-sub"> · {n.sub}</span>}</div>; })}
          </div>
          <ConfirmButton className="btn full" label={`안 읽은 ${unread.length}명에게 다시 알리기`} confirmLabel="정말 보낼까요? 한 번 더 누르세요" onConfirm={() => {
            if (busy) return; setBusy(true);
            data.nudgeNotice(post.id).then((n) => { toast(`${n}명에게 알림을 보냈어요`); onClose(); }).catch((e) => toast(e.message)).finally(() => setBusy(false));
          }} />
        </>
      )}
      {!list.loading && !list.error && unread.length === 0 && <div className="small">모두 읽었어요</div>}
      <button className="btn soft full" onClick={onClose}>닫기</button>
    </div>
  );
}

function PostCard({ post, staff, reload, readInfo }: { post: BoardPost; staff: boolean; reload: () => void; readInfo?: { reads: number; total: number } }) {
  const { s, toast } = useApp();
  const me = personOf(s.user!);
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const [readOpen, setReadOpen] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const act = (p: Promise<unknown>, ok?: string) => p.then(() => { if (ok) toast(ok); reload(); }).catch((e) => toast(e.message));
  // 선생님이 쓴 글(공지·분반 활동)에는 신고가 없어요. 신고는 글 메뉴 안에.
  const staffPost = post.kind === 'notice' || post.kind === 'class' || post.by.role === 'teacher' || post.by.role === 'admin';
  const canReport = !post.mine && !staff && !staffPost;

  return (
    <article className="card stack g10">
      <div className="row between items-start">
        <NameTag p={post.by} meta={post.gyoje ? `${post.gyoje.date.slice(5).replace('-', '/')} 토요교제` : post.prayer ? (post.prayer.source.includes('토요교제') ? post.prayer.source : `${post.prayer.source} · ${timeAgo(post.at)}`) : timeAgo(post.at)} />
        {(post.mine || staff || canReport) && <button className="circle-btn" onClick={() => setMenu(true)} aria-label="글 메뉴"><Icon name="more" size={20} /></button>}
      </div>
      {post.prayerFor && <div className="tiny muted">기도 부탁 · <b>{post.prayerFor}</b></div>}
      {post.title && post.kind !== 'gyoje' && <div className="bold fs16">{post.title}</div>}
      <Photos urls={post.photoUrls} n={post.photos ?? 0} />
      {post.gyoje && <div className="small"><b>참석</b> {post.gyoje.attend}명 · <b>말씀</b> {post.gyoje.word}</div>}
      {editing !== null ? (
        <div className="stack g8">
          <textarea className="input" value={editing} onChange={(e) => setEditing(e.target.value)} aria-label="글 고치기" />
          <div className="row g8">
            <button className="btn sm" onClick={() => { const v = editing; void data.editPost(post.id, v).then(() => { toast('고쳤어요'); setEditing(null); reload(); }).catch((e) => toast(e.message)); }}>저장</button>
            <button className="btn grey sm" onClick={() => setEditing(null)}>취소</button>
          </div>
        </div>
      ) : <div className="pre-line">{post.body}</div>}

      <div className="row g8 wrap">
        <button className="react" aria-pressed={post.reacted} onClick={() => act(data.toggleReaction(post.id, !post.reacted))}>
          <Icon name={post.kind === 'notice' || post.kind === 'prayer' ? 'pray' : 'heart'} /> {post.kind === 'prayer' ? '기도할게요' : post.kind === 'notice' ? '아멘' : '좋아요'} {post.likes}
        </button>
        {post.kind !== 'notice' && <button className="react" onClick={() => setOpen((o) => !o)}><Icon name="comment" /> 댓글 {post.comments.length}</button>}
        {post.prayer?.answered && <span className="tag green">응답됐어요</span>}
        {staff && post.kind === 'notice' && readInfo && <button className="react" onClick={() => setReadOpen(true)}><Icon name="check" /> 읽음 {readInfo.reads}/{readInfo.total}명</button>}
      </div>
      <Sheet open={readOpen} onClose={() => setReadOpen(false)} label="공지 읽음 확인"><ReadSheet post={post} onClose={() => setReadOpen(false)} /></Sheet>
      {post.kind === 'gyoje' && <span className="tiny muted">{post.jbchPosted ? '깨사모 중고등부 게시판에도 올라갔어요.' : '깨사모 게시판 게시를 기다리는 중이에요.'}</span>}

      {(open || post.comments.length > 0) && post.kind !== 'notice' && (
        <div className="stack g6">
          {post.comments.map((c) => (
            <div key={c.id} className="small callout tight">
              <div className="row between">
                <span><b>{c.ext ? c.by.name : nameLabel(c.by).main}</b>{c.ext && <span className="tag ml6">깨사모</span>} <span className="muted tiny">· {timeAgo(c.at)}</span></span>
                {(c.by.userid === me.userid || staff)
                  ? <ConfirmButton className="linkbtn" label="삭제" confirmLabel="삭제할까요?" onConfirm={() => act(data.deleteComment(c.id), '댓글을 지웠어요')} />
                  : <ConfirmButton className="linkbtn" label="신고" confirmLabel="신고할까요?" onConfirm={() => act(data.report({ commentId: c.id }), '신고했어요')} />}
              </div>
              <div>{c.text}</div>
            </div>
          ))}
          {open && (
            <form className="row" onSubmit={(e) => { e.preventDefault(); if (text.trim() && !sending) { setSending(true); void data.addComment(post.id, text.trim(), post.kind === 'gyoje' && !!post.jbchPosted).then(() => { setText(''); reload(); }).catch((err) => toast(err.message)).finally(() => setSending(false)); } }}>
              <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="모두가 보는 댓글이에요" aria-label="댓글" />
              <button className="btn sm" disabled={sending}>{sending ? '…' : '등록'}</button>
            </form>
          )}
          {open && post.kind === 'gyoje' && post.jbchPosted && (
            <span className="tiny muted">이 댓글은 깨사모 중고등부 게시판에도 내 이름으로 올라가요.</span>
          )}
        </div>
      )}

      <Sheet open={menu} onClose={() => setMenu(false)} label="글 메뉴">
        <div className="stack g8">
          {post.mine && post.kind !== 'gyoje' && <button className="btn grey full" onClick={() => { setEditing(post.body); setMenu(false); }}>고치기</button>}
          {post.mine && post.kind === 'prayer' && (
            <button className="btn grey full" onClick={() => { void act(data.setAnswered(post.id, !post.prayer?.answered), post.prayer?.answered ? '응답 표시를 뺐어요' : '응답됐어요로 바꿨어요'); setMenu(false); }}>
              {post.prayer?.answered ? '응답 표시 빼기' : '응답됐어요로 바꾸기'}
            </button>
          )}
          {staff && !post.mine && <button className="btn grey full" onClick={() => { void act(data.hidePost(post.id), '글을 숨겼어요'); setMenu(false); }}>숨기기 (교사)</button>}
          {canReport && <ConfirmButton className="btn grey full" label="선생님께 신고" confirmLabel="신고할까요? 한 번 더 누르세요" onConfirm={() => { void act(data.report({ postId: post.id }), '신고했어요. 선생님이 확인할게요'); setMenu(false); }} />}
          {(post.mine || staff) && <ConfirmButton className="btn full danger-fill" label="삭제" confirmLabel="삭제할까요? 한 번 더 누르세요" onConfirm={() => { void act(data.deletePost(post.id), '글을 지웠어요'); setMenu(false); }} />}
          <button className="btn soft full" onClick={() => setMenu(false)}>닫기</button>
        </div>
      </Sheet>
    </article>
  );
}

function Composer({ kind, onDone, onCancel }: { kind: BoardKind; onDone: () => void; onCancel: () => void }) {
  const { toast } = useApp();
  const [title, setTitle, clearTitle] = useDraft(`board:${kind}:title`);
  const [body, setBody, clearBody] = useDraft(`board:${kind}:body`);
  const [photos, setPhotos] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const needsTitle = kind !== 'prayer';
  return (
    <section className="card stack">
      {needsTitle && <div className="field"><label htmlFor="ct">제목</label><input id="ct" className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></div>}
      <div className="field"><label htmlFor="cb">{kind === 'class' ? '분반 활동 내용' : '내용'}</label><textarea id="cb" className="input" value={body} onChange={(e) => setBody(e.target.value)} /></div>
      {kind === 'class' && (
        <div className="field"><label htmlFor="cp">사진</label><label className="btn grey sm self-start"><input id="cp" type="file" accept="image/*" multiple className="sr-only" onChange={(e) => setPhotos([...(e.target.files ?? [])].slice(0, 10))} /><Icon name="photo" /> 사진 고르기</label>{photos.length > 0 && <span className="tiny muted">{photos.length}장 골랐어요</span>}</div>
      )}
      <button className="btn" disabled={busy || !body.trim() || (needsTitle && !title.trim())} onClick={async () => {
        setBusy(true);
        try { await data.createPost(kind, body.trim(), needsTitle ? title.trim() : undefined, photos); toast('올렸어요'); clearTitle(); clearBody(); setPhotos([]); onDone(); }
        catch (e) { toast(e instanceof Error ? e.message : '올리지 못했어요'); }
        finally { setBusy(false); }
      }}>{busy ? '올리는 중…' : '올리기'}</button>
      <button className="btn grey" disabled={busy} onClick={onCancel}>취소 (쓴 내용은 남아 있어요)</button>
    </section>
  );
}

export function Board() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as BoardKind) || 'notice';
  const { s, toast } = useApp();
  const u = s.user!;
  const me = personOf(u);
  const staff = u.role === 'teacher' || u.role === 'admin';
  const canNotice = staff;
  const [writing, setWriting] = useState(false);
  const [prayer, setPrayer, clearPrayer] = useDraft('board:prayer');
  const [anon, setAnon] = useState(false);
  const [praying, setPraying] = useState(false);
  const [classOnly, setClassOnly] = useState(true);
  const [replies, setReplies] = useState<Record<string, string>>({});
  const posts = useRemote(() => data.listPosts(tab, me.userid), [], [tab]);
  const anonList = useRemote(() => (tab === 'prayer' ? data.listAnon() : Promise.resolve([])), [], [tab]);
  const pending = useRemote(() => (tab === 'gyoje' && u.role !== 'student' ? data.pendingGyoje() : Promise.resolve([])), [], [tab]);
  const readInfo = useRemote(() => (tab === 'notice' && staff ? data.noticeSummary() : Promise.resolve({})), {} as Record<string, { reads: number; total: number }>, [tab]);
  // Seeing the notice tab counts as reading the notices on it.
  useEffect(() => {
    if (tab !== 'notice' || posts.loading) return;
    const ids = posts.data.filter((p) => !p.mine).map((p) => p.id);
    if (ids.length) void data.markNoticesRead(ids);
  }, [tab, posts.loading, posts.data]);
  // 교제록 tab: pull in comments written on the 깨사모 board.
  useEffect(() => {
    if (tab !== 'gyoje') return;
    let live = true;
    data.syncGyoje().then((n) => { if (live && n > 0) posts.reload(); }).catch(() => undefined);
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);
  const myAnon = anonList.data.filter((a) => a.by.userid === me.userid);
  const shown = tab === 'class' && classOnly && u.classId ? posts.data.filter((p) => p.by.classId === u.classId) : posts.data;

  return (
    <main className="page">
      <div className="topbar"><h1 className="title m0">게시판</h1></div>
      <div className="chips" role="group" aria-label="게시판 종류">
        {TABS.map(([k, l]) => <button key={k} className="chip" aria-pressed={tab === k} onClick={() => { setParams({ tab: k }, { replace: true }); setWriting(false); }}>{l}</button>)}
      </div>

      {tab === 'notice' && canNotice && (writing ? <Composer kind="notice" onDone={() => { setWriting(false); posts.reload(); }} onCancel={() => setWriting(false)} /> : <button className="btn soft full" onClick={() => setWriting(true)}><Icon name="pen" /> 공지 쓰기</button>)}
      {tab === 'class' && staff && (writing ? <Composer kind="class" onDone={() => { setWriting(false); posts.reload(); }} onCancel={() => setWriting(false)} /> : <button className="btn soft full" onClick={() => setWriting(true)}><Icon name="photo" /> 분반 활동 올리기</button>)}
      {tab === 'gyoje' && u.role !== 'student' && <Link to="/gyoje/write" className={`btn full ${staff ? 'soft' : ''}`}><Icon name="pen" /> 이번 주 교제록 쓰기</Link>}
      {tab === 'gyoje' && pending.data.map((g) => <PendingGyoje key={g.id} g={g} staff={staff} reload={pending.reload} />)}

      {tab === 'prayer' && (
        <section className="card stack">
          <div className="field">
            <label htmlFor="pr">기도제목 올리기</label>
            <textarea id="pr" className="input" value={prayer} onChange={(e) => setPrayer(e.target.value)} placeholder="함께 기도해 주세요…" />
          </div>
          {!staff && <label className="check small"><input type="checkbox" checked={anon} onChange={(e) => setAnon(e.target.checked)} /> 익명으로 (선생님만 볼 수 있어요)</label>}
          <button className="btn" disabled={!prayer.trim() || praying} onClick={async () => {
            if (praying) return;
            setPraying(true);
            try {
              if (anon) { await data.addAnon(prayer.trim()); toast('선생님께만 전달했어요'); anonList.reload(); }
              else { await data.createPost('prayer', prayer.trim()); toast('기도제목을 올렸어요'); posts.reload(); }
              clearPrayer(); setAnon(false);
            } catch (e) { toast(e instanceof Error ? e.message : '올리지 못했어요'); }
            finally { setPraying(false); }
          }}>{praying ? '올리는 중…' : '올리기'}</button>
        </section>
      )}

      {tab === 'prayer' && !staff && myAnon.length > 0 && (
        <section className="card stack g8">
          <div className="row between"><h3>내 익명 기도제목</h3><span className="tag">나와 선생님만</span></div>
          {myAnon.map((a) => (
            <div key={a.id} className="stack g4 callout">
              <span className="small">{a.text}</span>
              {a.reply ? <span className="small blue"><b>선생님 답장</b> · {a.reply}</span> : <span className="tiny muted">답장을 기다리는 중이에요</span>}
            </div>
          ))}
        </section>
      )}

      {tab === 'prayer' && staff && anonList.data.length > 0 && (
        <section className="card stack outlined">
          <div className="row between"><h3>익명 기도제목</h3><span className="tag blue">교사만 보기</span></div>
          {anonList.data.map((a) => (
            <div key={a.id} className="stack g6">
              <div className="callout">{a.text}<div className="tiny muted">작성자: {a.by.name} · {timeAgo(a.at)}</div></div>
              {a.reply ? <div className="small"><b>보낸 답장</b> {a.reply}</div> : (
                <form className="row" onSubmit={async (e) => { e.preventDefault(); const r = replies[a.id]?.trim(); if (r) { try { await data.replyAnon(a.id, r); toast('학생에게 답장을 보냈어요'); anonList.reload(); } catch (x) { toast(x instanceof Error ? x.message : '보내지 못했어요'); } } }}>
                  <input className="input" placeholder="학생에게 답장" value={replies[a.id] ?? ''} onChange={(e) => setReplies({ ...replies, [a.id]: e.target.value })} aria-label="답장" />
                  <button className="btn sm">보내기</button>
                </form>
              )}
            </div>
          ))}
        </section>
      )}

      {posts.error && <div className="card small danger">{posts.error}</div>}
      {tab === 'class' && u.classId && (
        <div className="seg" role="group" aria-label="분반 활동 보기">
          <button aria-pressed={classOnly} onClick={() => setClassOnly(true)}>우리 반</button>
          <button aria-pressed={!classOnly} onClick={() => setClassOnly(false)}>전체</button>
        </div>
      )}
      {!posts.loading && shown.length === 0 && !posts.error && <div className="empty">{tab === 'class' && classOnly && u.classId ? '우리 반 활동 글이 아직 없어요.' : '아직 글이 없어요.'}</div>}
      {shown.map((p) => <PostCard key={p.id} post={p} staff={staff} reload={posts.reload} readInfo={readInfo.data[p.id]} />)}
    </main>
  );
}

/** 승인 전 교제록: 선생님은 여기서 바로 승인·수정 요청, 쓴 사람은 수정 요청을 받으면 고치기. */
function PendingGyoje({ g, staff, reload }: { g: BoardPost; staff: boolean; reload: () => void }) {
  const { toast } = useApp();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const revise = g.gyoje?.status === 'revise';
  const run = (p: Promise<unknown>, ok: string) => { setBusy(true); p.then(() => { toast(ok); reload(); }).catch((e) => toast(e.message)).finally(() => setBusy(false)); };
  return (
    <div className="card flat stack g8">
      <div className="row between">
        <span className={`tag ${revise ? 'red' : 'blue'}`}>{revise ? '수정 요청됨' : '선생님 승인 대기'}</span>
        <span className="tiny muted">{timeAgo(g.at)}</span>
      </div>
      <div className="small">{g.title} · {g.by.name}{g.gyoje?.word ? ` · ${g.gyoje.word}` : ''}</div>
      {g.note && <div className="small danger">선생님 메모: {g.note}</div>}
      {g.mine && revise && <Link to={`/gyoje/write?edit=${g.id}`} className="btn sm self-start"><Icon name="pen" /> 고쳐서 다시 보내기</Link>}
      {staff && !revise && (
        <div className="stack g8">
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="수정 요청할 때 남길 말 (선택)" aria-label="수정 요청 메모" />
          <div className="row g8">
            <button className="btn f1" disabled={busy} onClick={() => { setBusy(true); data.approveGyoje(g.id).then((r) => { toast([r.jbchPosted ? '승인했어요 · 깨사모 게시판에도 올라갔어요' : `승인했어요 · 깨사모에는 아직 안 올라갔어요${r.why ? ` (${r.why})` : ''}`, data.sheetMessage(r.sheet)].filter(Boolean).join(' · ')); reload(); }).catch((e) => toast(e.message)).finally(() => setBusy(false)); }}>승인</button>
            <button className="btn grey f1" disabled={busy} onClick={() => run(data.reviseGyoje(g.id, note), '임원에게 수정 요청을 보냈어요')}>수정 요청</button>
          </div>
        </div>
      )}
      {!staff && !revise && <div className="tiny muted">선생님이 승인하면 앱과 깨사모 게시판에 올라가요.</div>}
    </div>
  );
}
