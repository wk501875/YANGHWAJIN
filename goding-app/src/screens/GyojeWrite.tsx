import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CLASSES, PEOPLE, PENDING_PRAYERS } from '../api/mock';
import { personOf, useApp } from '../store/AppStore';
import { Icon } from '../components/Icon';
import { PageHead } from '../components/ui';

// Sample roster per class; the real one comes from the 출석 sheet / approved members.
const ROSTER: Record<string, string[]> = {
  g1mB: ['한서준', '이도윤', '강민재'],
  g1fA: ['최유나', '서지안'],
  g2fA: ['정민서', '윤하은', '오세린'],
  g3mA: ['김태오', '문지호'],
};

function nextSaturday(): string {
  const d = new Date();
  d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7));
  return d.toISOString().slice(0, 10);
}

export function GyojeWrite() {
  const { s, submitGyoje, toast } = useApp();
  const nav = useNavigate();
  const [date, setDate] = useState(nextSaturday());
  const [word, setWord] = useState('');
  const [body, setBody] = useState('');
  const [photos, setPhotos] = useState<File[]>([]);
  const [attend, setAttend] = useState<Record<string, boolean>>({});
  const [prayers, setPrayers] = useState(PENDING_PRAYERS.map((p) => ({ name: p.who.name, text: p.text })));
  const total = Object.values(ROSTER).flat().length;
  const present = Object.values(attend).filter(Boolean).length;

  function submit() {
    submitGyoje({
      id: crypto.randomUUID(), kind: 'gyoje', by: personOf(s.user!), at: new Date().toISOString(),
      title: `${date.slice(5).replace('-', '/')} 토요교제`, body, photos: photos.length || 0, likes: 0, comments: [],
      gyoje: { date, word, attend: present, total, status: 'pending' },
    });
    toast('선생님께 승인 요청을 보냈어요');
    nav('/board?tab=gyoje');
  }

  return (
    <main className="page" style={{ paddingBottom: 40 }}>
      <PageHead back title="토요교제록" eyebrow="고등부 전체" />

      <section className="card stack">
        <div className="field"><label htmlFor="gd">날짜</label><input id="gd" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <div className="field">
          <label htmlFor="gp">사진</label>
          <input id="gp" type="file" accept="image/*" multiple className="input" onChange={(e) => setPhotos([...(e.target.files ?? [])])} />
          {photos.length > 0 && <span className="tiny muted">{photos.length}장 선택됨</span>}
        </div>
      </section>

      <section className="card stack">
        <div className="row between"><h3 style={{ margin: 0, fontSize: 15 }}>참석 체크</h3><span className="small muted num">{present} / {total}명</span></div>
        {Object.entries(ROSTER).map(([cid, names]) => (
          <div key={cid}>
            <div className="tiny muted" style={{ marginBottom: 6 }}>{CLASSES.find((c) => c.id === cid)?.name}</div>
            <div className="chips" style={{ flexWrap: 'wrap' }}>
              {names.map((n) => <button key={n} className="chip" aria-pressed={!!attend[n]} onClick={() => setAttend({ ...attend, [n]: !attend[n] })}>{n}</button>)}
            </div>
          </div>
        ))}
        <span className="tiny muted">체크하지 않은 학생은 출석 시트에 "불참"으로 기록돼요.</span>
      </section>

      <section className="card stack">
        <div className="field"><label htmlFor="gw">교제 말씀</label><input id="gw" className="input" placeholder="예: 히브리서 3:1-6" value={word} onChange={(e) => setWord(e.target.value)} /></div>
        <div className="field"><label htmlFor="gb">교제 내용</label><textarea id="gb" className="input" value={body} onChange={(e) => setBody(e.target.value)} /></div>
      </section>

      <section className="card stack">
        <h3 style={{ margin: 0, fontSize: 15 }}>기도부탁 (사람별)</h3>
        {prayers.map((p, i) => (
          <div key={i} className="row">
            <input className="input" style={{ width: 96 }} value={p.name} aria-label="이름" onChange={(e) => setPrayers(prayers.map((x, k) => k === i ? { ...x, name: e.target.value } : x))} />
            <input className="input" value={p.text} aria-label="기도부탁" onChange={(e) => setPrayers(prayers.map((x, k) => k === i ? { ...x, text: e.target.value } : x))} />
          </div>
        ))}
        <button className="btn soft sm" style={{ alignSelf: 'flex-start' }} onClick={() => setPrayers([...prayers, { name: PEOPLE.doyun.name, text: '' }])}><Icon name="plus" /> 사람 추가</button>
        <span className="tiny muted">승인되면 한 줄씩 기도제목 탭에 올라가요.</span>
      </section>

      <button className="btn full" disabled={!word || !body} onClick={submit}>선생님께 승인 요청</button>
      <p className="tiny muted" style={{ margin: 0, textAlign: 'center' }}>승인되면 깨사모 중고등부 게시판에 {s.user!.username} 이름으로 올라가요.</p>
    </main>
  );
}
