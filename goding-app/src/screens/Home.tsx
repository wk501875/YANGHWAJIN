import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CLASSES, SCORES, STUDENTS } from '../api/mock';
import { useApp, useDerived } from '../store/AppStore';
import { dateKey, readingFor } from '../lib/mccheyne';
import { fmt1, rank, studyScore, wordScore, wordScoreWithOneMore } from '../lib/scoring';
import { Icon } from '../components/Icon';
import { className, nameLabel, WEEKDAYS } from '../components/ui';
import { ClassChip, classColor, Flame, Ring } from '../components/fun';
import { personOf } from '../store/AppStore';

function greeting(h: number) {
  if (h < 5) return '아직 안 잤어요?';
  if (h < 12) return '좋은 아침!';
  if (h < 18) return '오늘도 화이팅!';
  return '오늘 하루 수고했어요';
}

export function Home() {
  const { s, toast } = useApp();
  const { doneToday, streak, studySec } = useDerived();
  const nav = useNavigate();
  const [kind, setKind] = useState<'word' | 'study'>('word');
  const u = s.user!;
  const now = new Date();
  const chapters = readingFor(now);
  const doneIdx = s.readDone[dateKey(now)] ?? [];
  const firstOpen = Math.max(0, chapters.findIndex((_, i) => !doneIdx.includes(i)));
  const myClass = SCORES.find((c) => c.classId === u.classId);
  const ranked = kind === 'word'
    ? rank(SCORES, wordScore, (x) => x.participatingRead).map((x) => [x.classId, wordScore(x)] as const)
    : rank(SCORES, studyScore, (x) => x.participatingStudy).map((x) => [x.classId, studyScore(x)] as const);
  const top = ranked[0]?.[1] ?? 1;
  const classMembers = CLASSES.find((c) => c.id === u.classId)?.members ?? 7;
  const classDoneToday = Math.min(classMembers, 5);
  const birthday = STUDENTS[3];
  const day = now.getDay();
  const me = nameLabel(personOf(u));

  return (
    <main className="page">
      <div className="topbar">
        <div>
          <div className="eyebrow">{now.getMonth() + 1}월 {now.getDate()}일 {WEEKDAYS[day]}요일</div>
          <h1 className="display" style={{ fontSize: 26 }}>{greeting(now.getHours())}<br /><b style={{ fontWeight: 700 }}>{u.username.length > 2 ? u.username.slice(1) : u.username}</b>{u.title ? ` ${u.title}님` : ''}</h1>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <span className="glass" style={{ background: '#fff', color: 'var(--ink)', boxShadow: 'var(--shadow)', display: 'inline-flex', alignItems: 'center', gap: 4, padding: '8px 12px' }}>
            <Flame size={18} /> <b className="num">{streak}</b>
          </span>
          <Link to="/more/calendar" className="circle-btn" aria-label="고등부 달력"><Icon name="calendar" /></Link>
        </div>
      </div>

      {/* 오늘의 맥체인 */}
      <section className="hero">
        <div className="row between">
          <span className="glass">오늘의 맥체인</span>
          <span className="glass"><Flame size={14} /> 연속 {streak}일</span>
        </div>
        <div className="row" style={{ gap: 18, margin: '16px 0 18px', alignItems: 'center' }}>
          <Ring value={doneToday} max={4}>
            <div>
              <div className="num" style={{ fontSize: 40, fontWeight: 900 }}>{doneToday}<span style={{ fontSize: 18, opacity: .8 }}>/4</span></div>
              <div style={{ fontSize: 12, opacity: .85 }}>{doneToday >= 4 ? '완료!' : '장 읽음'}</div>
            </div>
          </Ring>
          <div className="stack" style={{ gap: 6, minWidth: 0 }}>
            {chapters.map((c, i) => (
              <div key={c.ref} className="row" style={{ gap: 8, opacity: doneIdx.includes(i) ? .65 : 1 }}>
                <span style={{ width: 18, height: 18, borderRadius: 6, background: doneIdx.includes(i) ? '#fff' : 'rgb(255 255 255 / .25)', color: '#8b5cf6', display: 'grid', placeItems: 'center', flex: 'none' }}>
                  {doneIdx.includes(i) && <Icon name="check" size={12} stroke={3.5} />}
                </span>
                <span style={{ fontFamily: 'var(--serif)', fontSize: 16, textDecoration: doneIdx.includes(i) ? 'line-through' : undefined }}>{c.ref}</span>
              </div>
            ))}
          </div>
        </div>
        <button className="btn full" onClick={() => nav(doneToday >= 4 ? '/bible' : `/read/${firstOpen}`)}>
          <Icon name="book" /> {doneToday >= 4 ? '오늘 다 읽었어요! 다시 보기' : doneToday === 0 ? '오늘 말씀 시작하기' : `이어서 읽기 · ${4 - doneToday}장 남음`}
        </button>
      </section>

      <div className="grid2">
        <Link to="/study" className="card" style={{ textDecoration: 'none', color: '#fff', background: 'var(--night)', minHeight: 132, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div className="row between"><span className="small" style={{ opacity: .7 }}>오늘 공부</span>{s.study.runningSince && <span className="tag" style={{ background: 'rgb(163 230 53 / .2)', color: 'var(--lime)' }}>● 공부 중</span>}</div>
          <div className="num" style={{ fontSize: 28, fontWeight: 900, letterSpacing: '-0.02em' }}>{Math.floor(studySec / 3600)}<small style={{ fontSize: 14, opacity: .7 }}>시간 </small>{Math.floor((studySec % 3600) / 60)}<small style={{ fontSize: 14, opacity: .7 }}>분</small></div>
          <span className="small" style={{ opacity: .85 }}>타이머 열기 ›</span>
        </Link>
        <section className="card" style={{ minHeight: 132, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div className="small muted">이번 주</div>
          <div className="row" style={{ gap: 5, justifyContent: 'space-between' }} aria-label="이번 주 읽은 날">
            {['월', '화', '수', '목', '금', '토', '일'].map((d, i) => {
              const idx = (day + 6) % 7;
              const on = i < idx || (i === idx && doneToday >= 4);
              return (
                <span key={d} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, fontSize: 11, color: i === idx ? 'var(--ink)' : 'var(--muted)', fontWeight: i === idx ? 800 : 500 }}>
                  <span style={{ width: 22, height: 22, borderRadius: 8, display: 'grid', placeItems: 'center', background: on ? 'linear-gradient(135deg,#ff9f1c,#ff4f1f)' : i === idx ? '#fff' : 'var(--sunk)', boxShadow: i === idx && !on ? 'inset 0 0 0 2px #ff9f1c' : undefined }}>
                    {on && <Flame size={14} />}
                  </span>{d}
                </span>
              );
            })}
          </div>
          <div className="small"><b>{me.main}</b></div>
        </section>
      </div>

      {/* 우리 분반 */}
      <section className="card stack" style={{ borderTop: `4px solid ${classColor(u.classId)}` }}>
        <div className="row between">
          <div className="row" style={{ gap: 8 }}><ClassChip id={u.classId} name={className(u.classId) || '고등부'} /><b>오늘 맥체인</b></div>
          <span className="small muted num">{classDoneToday} / {classMembers}명</span>
        </div>
        <div className="row" style={{ gap: 6 }} aria-hidden="true">
          {Array.from({ length: classMembers }, (_, i) => (
            <span key={i} style={{ flex: 1, aspectRatio: '1', maxWidth: 34, borderRadius: '50%', display: 'grid', placeItems: 'center', background: i < classDoneToday ? classColor(u.classId) : 'var(--sunk)', color: '#fff' }}>
              {i < classDoneToday && <Icon name="check" size={14} stroke={3} />}
            </span>
          ))}
        </div>
        <button className="btn brand" onClick={() => toast(`아직 안 읽은 ${classMembers - classDoneToday}명에게 알림을 보냈어요`)}>
          <Icon name="megaphone" /> {classMembers - classDoneToday}명 남았어요! 분반에 알리기
        </button>
        <span className="tiny muted">누가 눌렀는지는 비밀이에요. 아직 안 읽은 분반 친구 모두에게 가요.</span>
      </section>

      {/* 분반 레이스 */}
      <div className="section-title">11월 분반 레이스 <small>마감 D-3</small></div>
      <section className="card stack">
        <div className="seg" role="group" aria-label="부문">
          <button aria-pressed={kind === 'word'} onClick={() => setKind('word')}>📖 말씀왕</button>
          <button aria-pressed={kind === 'study'} onClick={() => setKind('study')}>✏️ 열공왕</button>
        </div>
        <div className="race" key={kind}>
          {ranked.map(([id, score], i) => (
            <div key={id} className="race-row">
              <span className={`medal-no n${i + 1}`}>{i + 1}</span>
              <div className="race-track" style={{ outline: id === u.classId ? `2px solid ${classColor(id)}` : undefined, outlineOffset: 2 }}>
                <div className="race-fill" style={{ width: `${Math.max(34, (score / top) * 100)}%`, background: classColor(id), animationDelay: `${i * 0.08}s` }}>
                  <span>{className(id)}{id === u.classId ? ' · 우리' : ''}</span><span className="num">{fmt1(score)}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
        {kind === 'word' && myClass && (
          <div className="small" style={{ background: 'var(--brand-soft)', borderRadius: 16, padding: '12px 14px' }}>
            우리 분반 평균 {myClass.avgChapters}장 · 공유 {myClass.avgShares}회 · 참여 {myClass.participatingRead}/{myClass.members}명<br />
            <b style={{ color: 'var(--pink)' }}>한 명만 더 참여하면 {fmt1(wordScoreWithOneMore(myClass))}점으로 올라가요!</b>
          </div>
        )}
        {kind === 'study' && <div className="tiny muted">점수 = 1인 평균 공부 시간 × 참여 비율</div>}
      </section>

      {/* 오늘 소식 */}
      <div className="section-title">오늘의 소식</div>
      <section className="card row" style={{ background: 'linear-gradient(135deg,#fff3c4,#ffe0ec)' }}>
        <span style={{ fontSize: 34 }} aria-hidden="true">🎂</span>
        <div style={{ flex: 1 }}>
          <div className="bold">{birthday.who.name}의 생일이에요</div>
          <div className="small"><ClassChip id={birthday.who.classId} name={className(birthday.who.classId)} /></div>
        </div>
        <Link to="/board" className="btn sm white">축하하기</Link>
      </section>
      <section className="card row" style={{ background: 'linear-gradient(135deg,#e0ebff,#ede4ff)' }}>
        <span style={{ fontSize: 30 }} aria-hidden="true">📚</span>
        <div className="small" style={{ flex: 1 }}><b>이번 주 시험 보는 친구들</b><br />고1형제A 4명 · 고2자매A 3명 · 고3형제A 5명</div>
      </section>
      <Link to="/board" className="card" style={{ textDecoration: 'none', color: 'inherit' }}>
        <span className="tag gold">📢 공지</span>
        <div className="bold" style={{ marginTop: 8 }}>12월 겨울 수련회 신청 안내</div>
        <div className="small muted">12월 14일(주일)까지 분반 선생님께 신청해 주세요.</div>
      </Link>
    </main>
  );
}
