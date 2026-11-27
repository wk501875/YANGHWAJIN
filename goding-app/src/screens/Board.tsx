import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { BoardKind, Post } from '../api/types';
import { personOf, useApp } from '../store/AppStore';
import { Icon } from '../components/Icon';
import { NameTag, PageHead, timeAgo } from '../components/ui';

const TABS: Array<[BoardKind, string]> = [['notice', '공지'], ['gyoje', '교제록'], ['class', '분반 활동'], ['prayer', '기도제목']];

function Photos({ n }: { n: number }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(n, 3)}, 1fr)`, gap: 6 }}>
      {Array.from({ length: Math.min(n, 3) }, (_, i) => (
        <div key={i} style={{ aspectRatio: '1', borderRadius: 16, background: ['var(--peach)', 'var(--sky)', 'linear-gradient(150deg,#dff3ea,#f3fbf7)'][i], display: 'grid', placeItems: 'center', color: 'var(--muted)' }}>
          <Icon name="photo" />
        </div>
      ))}
    </div>
  );
}

function PostCard({ post }: { post: Post }) {
  const { s, toggleLike, togglePray, addComment, markAnswered } = useApp();
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const me = personOf(s.user!);
  const liked = !!s.liked[post.id];
  const prayed = !!s.prayed[post.id];

  return (
    <article className="card stack">
      <div className="row between">
        <NameTag p={post.by} meta={post.gyoje ? `${post.gyoje.date.slice(5).replace('-', '/')} 토요교제` : post.prayer ? post.prayer.source : timeAgo(post.at)} />
        {post.kind === 'notice' && <span className="tag gold">공지</span>}
      </div>
      {post.title && post.kind !== 'gyoje' && <div className="bold" style={{ fontSize: 16 }}>{post.title}</div>}
      {post.photos ? <Photos n={post.photos} /> : null}
      {post.gyoje && <div className="small"><b>참석</b> {post.gyoje.attend}/{post.gyoje.total}명 · <b>말씀</b> {post.gyoje.word}</div>}
      <div style={{ whiteSpace: 'pre-line' }}>{post.body}</div>

      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        {post.kind === 'prayer' ? (
          <button className="react" aria-pressed={prayed} onClick={() => togglePray(post.id)}><Icon name="pray" /> 기도할게요 {post.prayer!.count + (prayed ? 1 : 0)}</button>
        ) : (
          <button className="react" aria-pressed={liked} onClick={() => toggleLike(post.id)}><Icon name="heart" /> {post.kind === 'notice' ? '아멘' : '좋아요'} {post.likes + (liked ? 1 : 0)}</button>
        )}
        {post.kind !== 'notice' && <button className="react" onClick={() => setOpen((o) => !o)}><Icon name="comment" /> 댓글 {post.comments.length}</button>}
        {post.prayer?.answered && <span className="tag mint">응답됐어요</span>}
        {post.kind === 'prayer' && post.by.userid === me.userid && (
          <button className="react" onClick={() => markAnswered(post.id)}>{post.prayer!.answered ? '응답 표시 취소' : '응답됐어요로 바꾸기'}</button>
        )}
      </div>

      {post.kind === 'notice' && <span className="tiny muted">공지에는 댓글 대신 "아멘"만 달 수 있어요.</span>}
      {post.gyoje && <span className="tiny muted">깨사모 일산교회 교회학교게시판(중고등부)에도 올라갔어요.</span>}

      {(open || post.comments.length > 0) && post.kind !== 'notice' && (
        <div className="stack" style={{ gap: 8 }}>
          {post.comments.map((c) => (
            <div key={c.id} style={{ background: 'var(--sunk)', borderRadius: 14, padding: '8px 12px' }} className="small">
              <b>{c.by.name}</b> <span className="muted">· {timeAgo(c.at)}</span><div>{c.text}</div>
            </div>
          ))}
          {open && (
            <form className="row" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { addComment(post.id, me, text.trim()); setText(''); } }}>
              <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="모두가 보는 댓글이에요" aria-label="댓글" />
              <button className="btn sm">등록</button>
            </form>
          )}
        </div>
      )}
    </article>
  );
}

export function Board() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as BoardKind) || 'notice';
  const { s, addPrayer, addAnon, replyAnon, toast } = useApp();
  const u = s.user!;
  const me = personOf(u);
  const [prayer, setPrayer] = useState('');
  const [anon, setAnon] = useState(false);
  const [replies, setReplies] = useState<Record<string, string>>({});
  const isTeacher = u.role === 'teacher' || u.role === 'admin';
  const posts = s.posts.filter((p) => p.kind === tab);

  return (
    <main className="page">
      <PageHead title="게시판" eyebrow="일산교회 고등부" />
      <div className="chips" role="group" aria-label="게시판 종류">
        {TABS.map(([k, l]) => <button key={k} className="chip" aria-pressed={tab === k} onClick={() => setParams({ tab: k })}>{l}</button>)}
      </div>

      {tab === 'gyoje' && u.role === 'officer' && (
        <Link to="/gyoje/write" className="btn full"><Icon name="pen" /> 이번 주 교제록 쓰기</Link>
      )}
      {tab === 'gyoje' && s.pendingGyoje && u.role !== 'student' && (
        <div className="card flat stack" style={{ borderColor: 'var(--gold)' }}>
          <span className={`tag ${s.pendingGyoje.gyoje!.status === 'revise' ? 'warm' : 'gold'}`} style={{ alignSelf: 'flex-start' }}>
            {s.pendingGyoje.gyoje!.status === 'revise' ? '수정 요청됨' : '교사 승인 대기'}
          </span>
          <div className="small">{s.pendingGyoje.title} · {s.pendingGyoje.by.name}</div>
          <div className="tiny muted">{isTeacher ? '더보기 › 관리자 홈에서 승인할 수 있어요.' : '선생님이 승인하면 앱과 깨사모 게시판에 올라가요.'}</div>
        </div>
      )}
      {tab === 'class' && isTeacher && <button className="btn full" onClick={() => toast('분반 활동 쓰기는 다음 단계에서 열려요')}><Icon name="photo" /> 분반 활동 올리기</button>}

      {tab === 'prayer' && (
        <section className="card stack">
          <div className="field">
            <label htmlFor="pr">기도제목 올리기</label>
            <textarea id="pr" className="input" value={prayer} onChange={(e) => setPrayer(e.target.value)} placeholder="함께 기도해 주세요" />
          </div>
          <label className="row small"><input type="checkbox" checked={anon} onChange={(e) => setAnon(e.target.checked)} /> 익명으로 (선생님만 볼 수 있어요)</label>
          <button className="btn" disabled={!prayer.trim()} onClick={() => {
            if (anon) { addAnon(me, prayer.trim()); toast('선생님께만 전달했어요'); } else { addPrayer(me, prayer.trim()); toast('기도제목을 올렸어요'); }
            setPrayer(''); setAnon(false);
          }}>올리기</button>
        </section>
      )}

      {tab === 'prayer' && isTeacher && s.anon.length > 0 && (
        <section className="card stack" style={{ border: '1.5px solid var(--accent)' }}>
          <div className="row between"><h3 style={{ margin: 0, fontSize: 15 }}><Icon name="lock" size={16} /> 익명 기도제목</h3><span className="tag blue">교사만 보기</span></div>
          {s.anon.map((a) => (
            <div key={a.id} className="stack" style={{ gap: 6 }}>
              <div style={{ background: 'var(--sunk)', borderRadius: 14, padding: '10px 12px' }}>"{a.text}"<div className="tiny muted">작성자: {a.by.name} · {timeAgo(a.at)}</div></div>
              {a.reply ? <div className="small"><b>보낸 답장</b> {a.reply}</div> : (
                <form className="row" onSubmit={(e) => { e.preventDefault(); const r = replies[a.id]?.trim(); if (r) { replyAnon(a.id, r); toast('학생에게 답장을 보냈어요'); } }}>
                  <input className="input" placeholder="학생에게 답장" value={replies[a.id] ?? ''} onChange={(e) => setReplies({ ...replies, [a.id]: e.target.value })} aria-label="답장" />
                  <button className="btn sm blue">보내기</button>
                </form>
              )}
            </div>
          ))}
        </section>
      )}

      {posts.length === 0 ? <div className="empty">아직 글이 없어요.</div> : posts.map((p) => <PostCard key={p.id} post={p} />)}
    </main>
  );
}
