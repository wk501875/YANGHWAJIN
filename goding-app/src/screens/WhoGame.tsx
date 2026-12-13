import { useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../api/supabase';
import { useApp } from '../store/AppStore';
import { PageHead } from '../components/ui';
import { WhoHost, type Pub, type Secret } from '../lib/who';

interface Who { uid: string; name: string }

/** 관리자 테스트용 가상 선생님 (이 폰에만 있어요. 혼자서도 게임이 끝까지 도는지 볼 수 있게) */
const BOTS: Who[] = [{ uid: 'test-1', name: '가상1' }, { uid: 'test-2', name: '가상2' }, { uid: 'test-3', name: '가상3' }];

/** 교사 게시판 > 누구일까요? — 선생님들이 각자 폰으로 들어와 같은 판을 실시간으로 봐요. */
export function WhoGame() {
  const { s } = useApp();
  const u = s.user!;
  const me = u.id ?? u.userid;
  const myName = u.username;
  const admin = u.role === 'admin';

  const [status, setStatus] = useState<'connecting' | 'on' | 'off'>(supabase ? 'connecting' : 'off');
  const [pub, setPub] = useState<Pub | null>(null);
  const [people, setPeople] = useState<Who[]>([]);
  const [secret, setSecret] = useState<Secret | null>(null);
  const [holding, setHolding] = useState(false);

  const chRef = useRef<RealtimeChannel | null>(null);
  const hostRef = useRef<WhoHost | null>(null);
  const peopleRef = useRef<Who[]>([]);
  const names = useRef(new Map<string, string>());
  const [bots, setBots] = useState(false);
  const botsRef = useRef(false);
  const readRef = useRef<() => void>(() => undefined);
  const adminRef = useRef(admin);
  adminRef.current = admin;

  useEffect(() => {
    if (!supabase) return;
    const ch = supabase.channel('goding-who', { config: { broadcast: { self: false }, presence: { key: me } } });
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
        const p = payload as Pub;
        if (p.host !== me) hostRef.current = null; // 다른 사람이 진행을 맡았어요
        setPub((prev) => (prev && prev.rev >= p.rev ? prev : p));
      })
      .on('broadcast', { event: 'secret' }, ({ payload }) => {
        const sc = payload as Secret;
        if (sc.to === me || adminRef.current) setSecret(sc); // 관리자는 진행 확인용으로 정답을 늘 받아요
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

  // 꾹 누르던 손가락이 버튼 밖으로 나가도 바로 가려져요.
  useEffect(() => {
    if (!holding) return;
    const stop = () => setHolding(false);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    window.addEventListener('blur', stop);
    return () => {
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      window.removeEventListener('blur', stop);
    };
  }, [holding]);

  const toggleBots = () => { botsRef.current = !botsRef.current; setBots(botsRef.current); readRef.current(); };

  const nm = (uid: string | null) => (uid ? `${names.current.get(uid) ?? '선생님'}T` : '');
  const hostPresent = !!pub && people.some((p) => p.uid === pub.host);
  const host = hostRef.current && pub?.host === me ? hostRef.current : null;

  const becomeHost = () => {
    const ch = chRef.current;
    if (!ch) return;
    const h = new WhoHost(
      me,
      () => peopleRef.current.map((p) => p.uid),
      (p) => { setPub(p); void ch.send({ type: 'broadcast', event: 'state', payload: p }); },
      (sc) => { if (sc.to === me || admin) setSecret(sc); void ch.send({ type: 'broadcast', event: 'secret', payload: sc }); },
    );
    hostRef.current = h;
    h.reset();
  };

  const mySecret = secret && pub && pub.asker === me && secret.round === pub.round && (pub.stage === 'secret' || pub.stage === 'cards') ? secret.b : null;
  const peek = admin && !mySecret && secret && pub && secret.round === pub.round && (pub.stage === 'secret' || pub.stage === 'cards') ? secret.b : null;
  const active = !!pub && (pub.stage === 'secret' || pub.stage === 'cards' || pub.stage === 'reveal');
  const last = pub && pub.cards.length ? pub.cards[pub.cards.length - 1] : '';
  const before = pub ? pub.cards.slice(0, -1) : [];

  return (
    <main className="page">
      <PageHead back title="누구일까요?" right={<span className="tag blue">교사 전용</span>} />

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
              <div className="small muted">진행자 폰에서 카드와 정답 공개를 눌러요. 나머지 선생님은 각자 폰으로 같이 봐요.</div>
              <button className="btn full" onClick={becomeHost}>내가 진행하기</button>
            </section>
          )}

          {pub && hostPresent && pub.stage === 'idle' && (
            <section className="card hero stack">
              <div className="bold fs17">준비됐어요</div>
              <div className="small muted">질문자가 몰래 본 선생님을 카드 주제로 설명하면, 나머지가 누구인지 맞혀요. 이름은 말하지 않고 좋은 점 위주로 이야기해요.</div>
              {host ? (
                <>
                  <button className="btn full" disabled={people.length < 2} onClick={() => host.start()}>게임 시작</button>
                  {people.length < 2 && <div className="small muted">2명 이상 들어오면 시작할 수 있어요.</div>}
                </>
              ) : (
                <div className="small muted">{nm(pub.host)}이 시작하길 기다리고 있어요.</div>
              )}
            </section>
          )}

          {pub && hostPresent && pub.stage === 'done' && (
            <section className="card hero stack">
              <div className="bold fs17">모든 선생님이 한 번씩 공개됐어요</div>
              {host ? <button className="btn full" onClick={() => host.start()}>새 게임 시작</button> : <div className="small muted">{nm(pub.host)}이 새 게임을 시작할 수 있어요.</div>}
            </section>
          )}

          {pub && hostPresent && active && (
            <section className="card hero stack">
              <div>
                <div className="small muted">설명하는 사람</div>
                <div className="fs28 bold">{nm(pub.asker)}</div>
              </div>
              <div className="muted">↓</div>
              <div>
                <div className="small muted">{pub.stage === 'reveal' ? '정답' : '설명할 선생님'}</div>
                {pub.stage === 'reveal' ? (
                  <div className="fs28 bold" style={{ color: 'var(--accent)' }}>{nm(pub.reveal)}</div>
                ) : mySecret ? (
                  <button
                    type="button"
                    className="who-hold"
                    data-on={holding ? '1' : '0'}
                    onPointerDown={(e) => { e.preventDefault(); setHolding(true); }}
                    onContextMenu={(e) => e.preventDefault()}
                  >
                    {holding ? nm(mySecret) : '꾹 눌러서 확인'}
                  </button>
                ) : (
                  <div className="fs22 bold muted">?</div>
                )}
              </div>
              {peek && <div className="small muted">관리자 확인용 정답: <b>{nm(peek)}</b> (다른 선생님 폰에는 안 보여요)</div>}
              {pub.stage !== 'reveal' && pub.asker === me && <div className="small muted">폰을 가리고 누르고 있는 동안만 보여요. 이름은 말하지 않아요.</div>}
              {pub.stage === 'reveal' && <div className="small muted">{nm(pub.reveal)}이 한마디 하고, {nm(pub.asker)}이 그렇게 생각한 이유를 말해 주세요.</div>}
              {host && (
                <div className="row g8">
                  {pub.stage === 'secret' && <button className="btn f1" onClick={() => host.card()}>첫 카드 보기</button>}
                  {pub.stage === 'cards' && (
                    <>
                      <button className="btn grey f1" onClick={() => host.reveal()}>정답 공개</button>
                      <button className="btn f1" onClick={() => host.card()}>다음 카드</button>
                    </>
                  )}
                  {pub.stage === 'reveal' && <button className="btn f1" onClick={() => host.next()}>다음 판 · {nm(pub.reveal)}이 질문자</button>}
                </div>
              )}
            </section>
          )}

          {pub && hostPresent && active && last && (
            <section className="card stack">
              <div className="small muted">카드 {pub.cards.length}</div>
              <div className="bold fs17">{last}</div>
              {before.length > 0 && (
                <>
                  <div className="small muted">지난 카드</div>
                  <ol className="m0 small muted" style={{ paddingLeft: 20, lineHeight: 1.8 }}>
                    {before.map((c, i) => <li key={i}>{c}</li>)}
                  </ol>
                </>
              )}
            </section>
          )}

          {pub && hostPresent && (active || pub.stage === 'done') && (
            <div className="center small muted">공개된 선생님 {pub.shown} / {pub.total}명</div>
          )}

          {host && pub && pub.stage !== 'idle' && (
            <button className="btn grey full" onClick={() => host.reset()}>처음부터 다시</button>
          )}
        </>
      )}
    </main>
  );
}
