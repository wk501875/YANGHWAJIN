import { useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../api/supabase';
import { useApp } from '../store/AppStore';
import { PageHead } from '../components/ui';
import { QnaHost, type QPub } from '../lib/qna';

interface Who { uid: string; name: string }

/** 관리자 테스트용 가상 선생님 (이 폰에만 있어요. 혼자서도 게임이 끝까지 도는지 볼 수 있게) */
const BOTS: Who[] = [{ uid: 'test-1', name: '가상1' }, { uid: 'test-2', name: '가상2' }, { uid: 'test-3', name: '가상3' }];

/** 교사 게시판 > 질문 교제 — 질문자와 질문받을 사람을 랜덤으로 뽑고, 선생님들이 각자 폰으로 같은 화면을 실시간으로 봐요. */
export function QnaGame() {
  const { s } = useApp();
  const u = s.user!;
  const me = u.id ?? u.userid;
  const myName = u.username;
  const admin = u.role === 'admin';

  const [status, setStatus] = useState<'connecting' | 'on' | 'off'>(supabase ? 'connecting' : 'off');
  const [pub, setPub] = useState<QPub | null>(null);
  const [people, setPeople] = useState<Who[]>([]);

  const chRef = useRef<RealtimeChannel | null>(null);
  const hostRef = useRef<QnaHost | null>(null);
  const peopleRef = useRef<Who[]>([]);
  const names = useRef(new Map<string, string>());
  const [bots, setBots] = useState(false);
  const botsRef = useRef(false);
  const readRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    if (!supabase) return;
    const ch = supabase.channel('goding-qna', { config: { broadcast: { self: false }, presence: { key: me } } });
    chRef.current = ch;

    const readPeople = () => {
      const st = ch.presenceState<Who>();
      const list: Who[] = [];
      Object.values(st).forEach((arr) => {
        const f = arr[0];
        if (f) { list.push({ uid: f.uid, name: f.name }); names.current.set(f.uid, f.name); }
      });
      if (botsRef.current) BOTS.forEach((b) => { list.push(b); names.current.set(b.uid, b.name); });
      list.sort((a, b) => a.name.localeCompare(b.name, 'ko'));
      peopleRef.current = list;
      setPeople(list);
    };

    readRef.current = readPeople;
    ch.on('presence', { event: 'sync' }, readPeople)
      .on('presence', { event: 'join' }, () => { readPeople(); hostRef.current?.resend(); })
      .on('broadcast', { event: 'state' }, ({ payload }) => {
        const p = payload as QPub;
        if (p.host !== me) hostRef.current = null; // 다른 사람이 진행을 맡았어요
        setPub((prev) => (prev && prev.rev >= p.rev ? prev : p));
      })
      .subscribe((st) => {
        if (st === 'SUBSCRIBED') {
          void ch.track({ uid: me, name: myName });
          setStatus('on');
        } else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') {
          setStatus('off');
        }
      });

    return () => {
      hostRef.current = null;
      chRef.current = null;
      void supabase?.removeChannel(ch);
    };
  }, [me, myName]);

  const toggleBots = () => { botsRef.current = !botsRef.current; setBots(botsRef.current); readRef.current(); };

  const nm = (uid: string | null) => (uid ? `${names.current.get(uid) ?? '선생님'}T` : '');
  const hostPresent = !!pub && people.some((p) => p.uid === pub.host);
  const host = hostRef.current && pub?.host === me ? hostRef.current : null;

  const becomeHost = () => {
    const ch = chRef.current;
    if (!ch) return;
    const h = new QnaHost(
      me,
      () => peopleRef.current.map((p) => p.uid),
      (p) => { setPub(p); void ch.send({ type: 'broadcast', event: 'state', payload: p }); },
    );
    hostRef.current = h;
    h.reset();
  };

  const remaining = pub ? people.filter((p) => !pub.used.includes(p.uid)).length : 0;

  return (
    <main className="page">
      <PageHead back title="질문 교제" right={<span className="tag blue">교사 전용</span>} />

      {status !== 'on' && (
        <section className="card stack center">
          <div className="bold">{status === 'connecting' ? '연결하는 중이에요…' : '실시간 연결을 할 수 없어요'}</div>
          {status === 'off' && <div className="small muted">서버에 연결된 앱에서만 쓸 수 있어요. 잠시 후 다시 들어와 주세요.</div>}
        </section>
      )}

      {status === 'on' && (
        <>
          <section className="card stack">
            <div className="row between">
              <h3 className="m0 fs15">함께하는 선생님</h3>
              <span className="small muted">{people.length}명</span>
            </div>
            {admin && (
              <button className="btn sm grey" onClick={toggleBots}>{bots ? '가상 선생님 빼기' : '테스트용 가상 선생님 3명 넣기 (관리자)'}</button>
            )}
            <div className="row wrap g8">
              {people.map((p) => (
                <span key={p.uid} className={`tag${pub && p.uid === pub.host ? ' blue' : ''}`}>{p.name}T{pub && p.uid === pub.host ? ' · 진행' : ''}</span>
              ))}
            </div>
          </section>

          {(!pub || !hostPresent) && (
            <section className="card hero stack">
              <div className="bold fs17">진행자가 아직 없어요</div>
              <div className="small muted">진행자 폰에서 뽑기와 다음 차례를 눌러요. 나머지 선생님은 각자 폰으로 같이 봐요.</div>
              <button className="btn full" onClick={becomeHost}>내가 진행하기</button>
            </section>
          )}

          {pub && hostPresent && pub.stage === 'idle' && (
            <section className="card hero stack">
              <div className="bold fs17">준비됐어요</div>
              <div className="small muted">질문하는 사람이 뽑히면, 질문받을 사람도 랜덤으로 뽑혀요. 답한 사람이 다음 질문자가 돼요.</div>
              {host ? (
                <>
                  <button className="btn full" disabled={people.length < 2} onClick={() => host.start()}>첫 질문자 뽑기</button>
                  {people.length < 2 && <div className="small muted">2명 이상 들어오면 시작할 수 있어요.</div>}
                </>
              ) : (
                <div className="small muted">{nm(pub.host)}이 시작하길 기다리고 있어요.</div>
              )}
            </section>
          )}

          {pub && hostPresent && pub.stage === 'done' && (
            <section className="card hero stack">
              <div className="bold fs17">한 바퀴 완료</div>
              <div className="small muted">모든 선생님이 한 번씩 질문하고 답했어요.</div>
              {host ? <button className="btn full" onClick={() => host.start()}>새 바퀴 시작</button> : <div className="small muted">{nm(pub.host)}이 새 바퀴를 시작할 수 있어요.</div>}
            </section>
          )}

          {pub && hostPresent && pub.stage === 'ask' && (
            <>
              <section className="card hero stack">
                <div>
                  <div className="small muted">질문하는 사람</div>
                  <div className="fs28 bold">{nm(pub.asker)}</div>
                </div>
                <div className="muted">↓</div>
                <div>
                  <div className="small muted">답하는 사람</div>
                  <div className={`fs28 bold${pub.target ? '' : ' muted'}`} style={pub.target ? { color: 'var(--accent)' } : undefined}>{pub.target ? nm(pub.target) : '?'}</div>
                </div>
                {host && (
                  <div className="row g8">
                    {!pub.target ? (
                      <button className="btn f1" onClick={() => host.draw()}>대상 뽑기</button>
                    ) : (
                      <>
                        <button className="btn grey f1" onClick={() => host.reroll()}>다시 뽑기</button>
                        <button className="btn f1" onClick={() => host.next()}>{remaining === 0 ? '마무리' : '답변 끝 · 다음 차례'}</button>
                      </>
                    )}
                  </div>
                )}
                {pub.target && remaining === 0 && <div className="small muted">마지막 차례예요. 답변이 끝나면 한 바퀴가 마무리돼요.</div>}
              </section>

              <section className="card stack">
                <div className="row between">
                  <h3 className="m0 fs15">질문 힌트</h3>
                  {host && <button className="btn sm" onClick={() => host.giveHint()}>{pub.hint ? '다른 질문' : '질문 보기'}</button>}
                </div>
                <div className={pub.hint ? 'bold fs17' : 'small muted'}>{pub.hint || (host ? '질문이 안 떠오르면 눌러 보세요.' : '질문이 안 떠오르면 진행자가 힌트를 보여줄 거예요.')}</div>
              </section>

              <section className="card stack">
                <div className="row between">
                  <h3 className="m0 fs15">진행 상황</h3>
                  <span className="small muted">남은 사람 {remaining}명</span>
                </div>
                <div className="row wrap g8">
                  {people.map((p) => (
                    <span key={p.uid} className={`tag${p.uid === pub.asker || p.uid === pub.target ? ' blue' : ''}`} style={pub.used.includes(p.uid) && p.uid !== pub.asker && p.uid !== pub.target ? { opacity: 0.5 } : undefined}>{p.name}T</span>
                  ))}
                </div>
                {pub.hist.length > 0 && (
                  <ol className="m0 small muted" style={{ paddingLeft: 20, lineHeight: 1.8 }}>
                    {pub.hist.map((h, i) => <li key={i}>{nm(h[0])} → {nm(h[1])}</li>)}
                  </ol>
                )}
              </section>
            </>
          )}

          {host && pub && pub.stage !== 'idle' && (
            <button className="btn grey full" onClick={() => host.reset()}>처음부터 다시</button>
          )}
        </>
      )}
    </main>
  );
}
