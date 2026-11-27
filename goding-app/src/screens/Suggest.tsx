import { useState } from 'react';
import type { Suggestion } from '../api/types';
import { personOf, useApp } from '../store/AppStore';
import { Icon } from '../components/Icon';
import { NameTag, PageHead } from '../components/ui';

const STATUS: Record<Suggestion['status'], [string, string]> = {
  new: ['접수됨', ''], review: ['검토 중', 'gold'], building: ['만드는 중', 'blue'], done: ['완성', 'mint'], declined: ['어려워요', 'warm'],
};

export function Suggest() {
  const { s, addSuggestion, likeSuggestion, setSuggestionStatus, toast } = useApp();
  const [title, setTitle] = useState('');
  const isTeacher = s.user!.role === 'teacher' || s.user!.role === 'admin';

  return (
    <main className="page">
      <PageHead back title="기능 건의" />
      <section className="card stack">
        <div className="field"><label htmlFor="sg">이런 기능이 있으면 좋겠어요</label><input id="sg" className="input" placeholder="예: 큐티 노트" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
        <button className="btn" disabled={!title.trim()} onClick={() => { addSuggestion(personOf(s.user!), title.trim()); setTitle(''); toast('건의를 접수했어요'); }}>건의하기</button>
        <span className="tiny muted">선생님이 검토하고 상태를 바꿔요. 완성되면 공지로 소개해요.</span>
      </section>
      {s.suggestions.map((x) => {
        const liked = !!s.suggestionLikes[x.id];
        return (
          <article key={x.id} className="card stack">
            <div className="row between"><span className="bold">{x.title}</span><span className={`tag ${STATUS[x.status][1]}`}>{STATUS[x.status][0]}</span></div>
            <NameTag p={x.by} size={28} />
            {x.reason && <div className="small muted">{x.reason}</div>}
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <button className="react" aria-pressed={liked} onClick={() => likeSuggestion(x.id)}><Icon name="heart" /> 공감 {x.likes + (liked ? 1 : 0)}</button>
              {isTeacher && (
                <select className="input" style={{ width: 'auto', padding: '6px 10px' }} aria-label="상태 바꾸기" value={x.status}
                  onChange={(e) => { const st = e.target.value as Suggestion['status']; setSuggestionStatus(x.id, st, st === 'declined' ? x.reason || '이유를 적어 주세요' : undefined); toast('상태를 바꿨어요'); }}>
                  {Object.entries(STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
                </select>
              )}
            </div>
          </article>
        );
      })}
    </main>
  );
}
