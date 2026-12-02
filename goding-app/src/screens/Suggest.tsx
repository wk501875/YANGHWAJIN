import { useState } from 'react';
import type { Suggestion } from '../api/types';
import * as data from '../api/data';
import { personOf, useApp } from '../store/AppStore';
import { useRemote } from '../lib/useRemote';
import { useDraft } from '../lib/draft';
import { Icon } from '../components/Icon';
import { ConfirmButton, NameTag, PageHead } from '../components/ui';

const STATUS: Record<Suggestion['status'], [string, string]> = {
  new: ['접수됨', ''], review: ['검토 중', ''], building: ['만드는 중', 'blue'], done: ['완성', 'green'], declined: ['어려워요', 'red'],
};

export function Suggest() {
  const { s, toast } = useApp();
  const me = personOf(s.user!);
  const isTeacher = s.user!.role === 'teacher' || s.user!.role === 'admin';
  const list = useRemote(() => data.listSuggestions(me.userid), []);
  const [title, setTitle, clearTitle] = useDraft('suggest');
  const [reason, setReason] = useState<Record<string, string>>({});
  const run = (p: Promise<unknown>, ok?: string) => p.then(() => { if (ok) toast(ok); list.reload(); }).catch((e) => toast(e.message));

  return (
    <main className="page">
      <PageHead back title="기능 건의" />
      <section className="card stack">
        <div className="field"><label htmlFor="sg">이런 기능이 있으면 좋겠어요</label><input id="sg" className="input" placeholder="예: 큐티 노트" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
        <button className="btn" disabled={!title.trim()} onClick={() => { void run(data.addSuggestion(title.trim()), '건의를 접수했어요'); clearTitle(); }}>건의하기</button>
        <span className="tiny muted">선생님이 검토하고 상태를 바꿔요. 완성되면 공지로 소개해요.</span>
      </section>
      {!list.loading && list.data.length === 0 && <div className="empty">아직 건의가 없어요. 첫 건의를 남겨 주세요.</div>}
      {list.data.map((x) => (
        <article key={x.id} className="card stack" style={{ gap: 10 }}>
          <div className="row between"><span className="bold">{x.title}</span><span className={`tag ${STATUS[x.status][1]}`}>{STATUS[x.status][0]}</span></div>
          <NameTag p={x.by} size={28} />
          {x.reason && <div className="small muted">{x.reason}</div>}
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button className="react" aria-pressed={x.liked} onClick={() => run(data.likeSuggestion(x.id, !x.liked))}><Icon name="heart" /> 공감 {x.likes}</button>
            {x.mine && x.status === 'new' && <ConfirmButton className="react" label="삭제" confirmLabel="정말 삭제" onConfirm={() => run(data.deleteSuggestion(x.id), '건의를 지웠어요')} />}
          </div>
          {isTeacher && (
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <select className="input" style={{ width: 'auto' }} aria-label="상태 바꾸기" value={x.status}
                onChange={(e) => run(data.setSuggestionStatus(x.id, e.target.value as Suggestion['status'], reason[x.id] || x.reason), '상태를 바꿨어요')}>
                {Object.entries(STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
              </select>
              <input className="input" style={{ flex: 1, minWidth: 140 }} placeholder="학생에게 보일 한 줄 (선택)" value={reason[x.id] ?? x.reason ?? ''} onChange={(e) => setReason({ ...reason, [x.id]: e.target.value })}
                onBlur={() => reason[x.id] !== undefined && reason[x.id] !== (x.reason ?? '') && run(data.setSuggestionStatus(x.id, x.status, reason[x.id]))} aria-label="이유" />
            </div>
          )}
        </article>
      ))}
    </main>
  );
}
