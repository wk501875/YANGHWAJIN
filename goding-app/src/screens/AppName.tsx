import { useState } from 'react';
import { personOf, useApp } from '../store/AppStore';
import { NameTag, PageHead } from '../components/ui';

export function AppName() {
  const { s, addName, vote, toast } = useApp();
  const [name, setName] = useState('');
  const [why, setWhy] = useState('');
  const total = s.names.reduce((n, x) => n + x.votes, 0) + (s.myVote ? 1 : 0);

  return (
    <main className="page">
      <PageHead back title="앱 이름 정하기" eyebrow="1주차 · 후보 제출" />
      <section className="card" style={{ background: 'var(--peach)' }}>
        <div className="small" style={{ color: 'var(--ink-2)' }}>1주차 후보 제출 → 2주차 결선 투표 → 3주차 주일 발표</div>
        <div className="display" style={{ fontSize: 22, marginTop: 6 }}>우리 앱의 이름을 지어 주세요</div>
      </section>

      {s.myNames < 2 ? (
        <section className="card stack">
          <div className="field"><label htmlFor="n1">이름 후보</label><input id="n1" className="input" placeholder="예: 동행" value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="field"><label htmlFor="n2">이유 한 줄</label><input id="n2" className="input" value={why} onChange={(e) => setWhy(e.target.value)} /></div>
          <button className="btn" disabled={!name.trim()} onClick={() => { addName(personOf(s.user!), name.trim(), why.trim() || '이유 없음'); setName(''); setWhy(''); toast('후보를 냈어요'); }}>후보 내기 ({2 - s.myNames}개 남음)</button>
        </section>
      ) : <div className="card small muted">후보 2개를 모두 냈어요. 마음에 드는 후보에 투표해 주세요.</div>}

      <div className="section-title">지금까지 나온 후보 <small>1인 1표</small></div>
      <section className="card stack">
        {s.names.map((x) => {
          const v = x.votes + (s.myVote === x.id ? 1 : 0);
          return (
            <div key={x.id} className="stack" style={{ gap: 6, paddingBottom: 10, borderBottom: '1px solid var(--line)' }}>
              <div className="row between">
                <div><div className="bold" style={{ fontFamily: 'var(--serif)', fontSize: 19, fontWeight: 400 }}>{x.name}</div><div className="small muted">{x.why}</div></div>
                <button className={`btn sm ${s.myVote === x.id ? 'blue' : 'soft'}`} onClick={() => vote(x.id)}>{s.myVote === x.id ? '투표함' : '투표'}</button>
              </div>
              <div className="row"><div className="bar" style={{ flex: 1 }}><i style={{ width: `${total ? (v / total) * 100 : 0}%` }} /></div><span className="small num" style={{ width: 40, textAlign: 'right' }}>{v}표</span></div>
              <NameTag p={x.by} size={24} />
            </div>
          );
        })}
      </section>
    </main>
  );
}
