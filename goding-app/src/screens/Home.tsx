import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CLASSES, SCORES, STUDENTS } from '../api/mock';
import { useApp, useDerived } from '../store/AppStore';
import { dateKey, readingFor } from '../lib/mccheyne';
import { fmt1, rank, studyScore, wordScore, wordScoreWithOneMore } from '../lib/scoring';
import { Icon } from '../components/Icon';
import { className, WEEKDAYS } from '../components/ui';

function greeting(h: number) {
  if (h < 5) return '늦은 밤이에요';
  if (h < 12) return '좋은 아침이에요';
  if (h < 18) return '좋은 오후예요';
  return '좋은 저녁이에요';
}

export function Home() {
  const { s, toast } = useApp();
  const { doneToday, streak, studySec } = useDerived();
  const nav = useNavigate();
  const [kind, setKind] = useState<'word' | 'study'>('word');
  const u = s.user!;
  const now = new Date();
  const chapters = readingFor(now);
  const myClass = SCORES.find((c) => c.classId === u.classId);
  const ranked = kind === 'word'
    ? rank(SCORES, wordScore, (x) => x.participatingRead).map((x) => [x.classId, wordScore(x)] as const)
    : rank(SCORES, studyScore, (x) => x.participatingStudy).map((x) => [x.classId, studyScore(x)] as const);
  const classMembers = CLASSES.find((c) => c.id === u.classId)?.members ?? 7;
  const classDoneToday = Math.min(classMembers, 5);
  const doneIdx = s.readDone[dateKey(now)] ?? [];
  const firstOpen = Math.max(0, chapters.findIndex((_, i) => !doneIdx.includes(i)));
  const birthday = STUDENTS[3];
  const day = now.getDay();

  return (
    <main className="page">
      <div className="topbar">
        <div>
          <div className="eyebrow">{greeting(now.getHours())}, {u.username.slice(-2)}</div>
          <h1 className="display">{now.getMonth() + 1}월 {now.getDate()}일 {WEEKDAYS[day]}요일</h1>
        </div>
        <Link to="/more/calendar" className="circle-btn" aria-label="고등부 달력"><Icon name="calendar" /></Link>
      </div>

      {/* 오늘의 맥체인 */}
      <section className="card" style={{ background: 'var(--peach)', padding: 20 }}>
        <div className="row between">
          <span className="small" style={{ color: 'var(--ink-2)' }}>오늘의 맥체인</span>
          <span className="tag" style={{ background: 'rgb(255 255 255 / .7)' }}>연속 {streak}일</span>
        </div>
        <div className="display num" style={{ fontSize: 44, margin: '8px 0 2px' }}>{doneToday}<span style={{ fontSize: 22, color: 'var(--ink-2)' }}> / 4장</span></div>
        <div className="small" style={{ color: 'var(--ink-2)' }}>{chapters.map((c) => c.ref).join(' · ')}</div>
        <div className="ticks" style={{ margin: '14px 0 16px' }} aria-hidden="true">
          {Array.from({ length: 40 }, (_, i) => <i key={i} className={`${i % 10 === 0 ? 'big' : ''} ${i < doneToday * 10 ? 'on' : ''}`} />)}
        </div>
        <button className="btn full" onClick={() => nav(doneToday >= 4 ? '/bible' : `/read/${firstOpen}`)}>
          <Icon name="book" /> {doneToday >= 4 ? '오늘 읽기 완료' : '이어서 읽기'}
        </button>
      </section>

      <div className="grid2">
        <section className="card">
          <div className="small muted">연속 읽기</div>
          <div className="display num" style={{ fontSize: 26 }}>{streak}일</div>
          <div className="dots" style={{ marginTop: 10 }} aria-hidden="true">
            {['월', '화', '수', '목', '금', '토', '일'].map((d, i) => {
              const idx = (day + 6) % 7;
              return <span key={d}><i className={i < idx ? 'on' : i === idx ? (doneToday >= 4 ? 'today' : '') : ''} />{d}</span>;
            })}
          </div>
        </section>
        <Link to="/study" className="card" style={{ textDecoration: 'none', color: 'inherit', background: 'var(--sky)' }}>
          <div className="small muted">오늘 공부</div>
          <div className="display num" style={{ fontSize: 26 }}>{Math.floor(studySec / 3600)}시간 {Math.floor((studySec % 3600) / 60)}분</div>
          <div className="small" style={{ marginTop: 10, color: 'var(--accent)', fontWeight: 600 }}>{s.study.runningSince ? '● 공부 중' : '타이머 열기 ›'}</div>
        </Link>
      </div>

      {/* 우리 분반 */}
      <section className="card stack">
        <div className="row between">
          <h3 style={{ margin: 0, fontSize: 15 }}>{className(u.classId) || '고등부'} 오늘 맥체인</h3>
          <span className="small muted num">{classDoneToday} / {classMembers}명</span>
        </div>
        <div className="row" style={{ gap: 4 }} aria-hidden="true">
          {Array.from({ length: classMembers }, (_, i) => <i key={i} style={{ flex: 1, height: 10, borderRadius: 4, background: i < classDoneToday ? 'var(--warm)' : 'var(--sunk)' }} />)}
        </div>
        <button className="btn soft" onClick={() => toast(`아직 안 읽은 ${classMembers - classDoneToday}명에게 알림을 보냈어요`)}>
          <Icon name="megaphone" /> 아직 {classMembers - classDoneToday}명 남았어요 · 분반에 알리기
        </button>
        <span className="tiny muted">누가 눌렀는지는 알 수 없고, 아직 안 읽은 분반 친구 모두에게 가요.</span>
      </section>

      {/* 분반 레이스 */}
      <div className="section-title">11월 분반 레이스 <small>마감 D-3</small></div>
      <section className="card stack">
        <div className="seg" role="group" aria-label="부문">
          <button aria-pressed={kind === 'word'} onClick={() => setKind('word')}>말씀왕</button>
          <button aria-pressed={kind === 'study'} onClick={() => setKind('study')}>열공왕</button>
        </div>
        <div>
          {ranked.map(([id, score], i) => (
            <div key={id} className="list-row" style={{ fontWeight: id === u.classId ? 700 : 400 }}>
              <span className="num" style={{ width: 18, fontWeight: 800, color: i === 0 ? 'var(--gold)' : 'var(--muted)' }}>{i + 1}</span>
              <span style={{ flex: 1 }}>{className(id)}{id === u.classId && <span className="tag warm" style={{ marginLeft: 6 }}>우리 분반</span>}</span>
              <span className="num">{fmt1(score)}점</span>
            </div>
          ))}
        </div>
        {kind === 'word' && myClass && (
          <div className="small" style={{ background: 'var(--warm-soft)', borderRadius: 14, padding: '10px 12px' }}>
            우리 분반: 평균 {myClass.avgChapters}장 · 공유 {myClass.avgShares}회 · 참여 {myClass.participatingRead}/{myClass.members}명<br />
            <b style={{ color: 'var(--warm)' }}>1명만 더 참여하면 {fmt1(wordScoreWithOneMore(myClass))}점!</b>
          </div>
        )}
        {kind === 'study' && <div className="tiny muted">점수 = 1인 평균 공부 시간 × 참여 비율</div>}
      </section>

      {/* 오늘 소식 */}
      <div className="section-title">오늘</div>
      <section className="card stack">
        <div className="row between">
          <span><span className="tag warm">생일</span> <b>{birthday.who.name}</b> <span className="muted small">· {className(birthday.who.classId)}</span> 생일이에요</span>
          <Link to="/board" className="btn soft sm">축하하기</Link>
        </div>
        <div className="small muted">이번 주 시험 보는 친구들: 고1형제A 4명, 고2자매B 3명, 고3형제A 5명</div>
      </section>
      <Link to="/board" className="card" style={{ textDecoration: 'none', color: 'inherit' }}>
        <span className="tag gold">공지</span>
        <div className="bold" style={{ marginTop: 8 }}>12월 겨울 수련회 신청 안내</div>
        <div className="small muted">12월 14일(주일)까지 분반 선생님께 신청해 주세요.</div>
      </Link>
    </main>
  );
}
