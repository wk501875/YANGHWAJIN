import { useState } from 'react';
import * as data from '../api/data';
import { personOf, useApp } from '../store/AppStore';
import { useRemote } from '../lib/useRemote';
import { NameTag, PageHead } from '../components/ui';

export function AppName() {
  const { s, toast } = useApp();
  const me = personOf(s.user!);
  const list = useRemote(() => data.listNames(me.userid), { names: [], myVote: null });
  const [name, setName] = useState('');
  const [why, setWhy] = useState('');
  const mine = list.data.names.filter((n) => n.mine).length;
  const total = list.data.names.reduce((n, x) => n + x.votes, 0);
  const run = (p: Promise<unknown>, ok?: string) => p.then(() => { if (ok) toast(ok); list.reload(); }).catch((e) => toast(e.message));

  return (
    <main className="page">
      <PageHead back title="앱 이름 정하기" />
      <section className="card stack" style={{ gap: 6 }}>
        <span className="small muted">후보 제출 → 결선 투표 → 주일 발표</span>
        <span className="display">우리 앱의 이름을 지어 주세요</span>
      </section>

      {mine < 2 ? (
        <section className="card stack">
          <div className="field"><label htmlFor="n1">이름 후보</label><input id="n1" className="input" placeholder="예: 동행" value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="field"><label htmlFor="n2">이유 한 줄</label><input id="n2" className="input" value={why} onChange={(e) => setWhy(e.target.value)} /></div>
          <button className="btn" disabled={!name.trim()} onClick={() => { void run(data.addName(name.trim(), why.trim()), '후보를 냈어요'); setName(''); setWhy(''); }}>후보 내기 ({2 - mine}개 남음)</button>
        </section>
      ) : <div className="card small muted">후보 2개를 모두 냈어요. 마음에 드는 후보에 투표해 주세요.</div>}

      <div className="section-title">지금까지 나온 후보 <small>1인 1표</small></div>
      <section className="card stack">
        {list.data.names.length === 0 && <span className="small muted">아직 후보가 없어요.</span>}
        {list.data.names.map((x) => {
          const voted = list.data.myVote === x.id;
          return (
            <div key={x.id} className="stack" style={{ gap: 6, paddingBottom: 12, borderBottom: '1px solid var(--sunk)' }}>
              <div className="row between">
                <div><div className="bold" style={{ fontSize: 18 }}>{x.name}</div><div className="small muted">{x.why}</div></div>
                <button className={`btn sm ${voted ? '' : 'soft'}`} onClick={() => run(data.vote(voted ? null : x.id))}>{voted ? '투표함' : '투표'}</button>
              </div>
              <div className="row"><div className="bar" style={{ flex: 1 }}><i style={{ width: `${total ? (x.votes / total) * 100 : 0}%` }} /></div><span className="small num" style={{ width: 40, textAlign: 'right' }}>{x.votes}표</span></div>
              <NameTag p={x.by} size={24} />
            </div>
          );
        })}
      </section>
    </main>
  );
}
