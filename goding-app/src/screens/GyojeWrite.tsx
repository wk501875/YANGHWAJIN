import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as data from '../api/data';
import { useApp } from '../store/AppStore';
import { useRemote } from '../lib/useRemote';
import { useDraft } from '../lib/draft';
import { Icon } from '../components/Icon';
import { className, PageHead } from '../components/ui';

function nextSaturday(): string {
  const d = new Date();
  d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function GyojeWrite() {
  const { s, toast } = useApp();
  const nav = useNavigate();
  const [date, setDate] = useState(nextSaturday());
  const [word, setWord, clearWord] = useDraft('gyoje:word');
  const [body, setBody, clearBody] = useDraft('gyoje:body');
  const [photos, setPhotos] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [attend, setAttend] = useState<Record<string, boolean>>({});
  const [prayers, setPrayers] = useState<Array<{ name: string; text: string }>>([{ name: '', text: '' }]);
  const [busy, setBusy] = useState(false);
  const { data: members } = useRemote(data.listMembers, []);
  const { data: rosterRows } = useRemote(data.listRoster, []);

  useEffect(() => {
    const urls = photos.map((f) => URL.createObjectURL(f));
    setPreviews(urls);
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [photos]);

  // 고등부 전체 명단, 분반별로 묶음: 분반 편성표 학생 전원 + 편성표에 없는 승인 회원. key = 이름 (분반 안에서 유일)
  const roster = useMemo(() => {
    const by = new Map<string, Array<{ key: string; name: string; id?: string }>>();
    const add = (cid: string, name: string, id?: string) => {
      const list = by.get(cid) ?? by.set(cid, []).get(cid)!;
      if (!list.some((x) => x.name === name)) list.push({ key: `${cid}:${name}`, name, id });
    };
    for (const r of rosterRows) if (r.kind === 'student' && r.classId) add(r.classId, r.name, members.find((m) => m.approved && m.name === r.name && m.classId === r.classId)?.id);
    for (const m of members) if (m.approved && (m.role === 'student' || m.role === 'officer') && m.classId) add(m.classId, m.name, m.id);
    return [...by.entries()].sort((a, b) => className(a[0]).localeCompare(className(b[0])));
  }, [members, rosterRows]);
  const total = roster.reduce((n, [, l]) => n + l.length, 0);
  const present = Object.values(attend).filter(Boolean).length;

  async function submit() {
    setBusy(true);
    try {
      const picked = roster.flatMap(([, l]) => l).filter((n) => attend[n.key]);
      await data.submitGyoje({ date, word, body, attendees: picked.flatMap((n) => (n.id ? [n.id] : [])), attendeeNames: picked.map((n) => n.name), prayers, photos });
      clearWord(); clearBody();
      toast('선생님께 승인 요청을 보냈어요');
      nav('/board?tab=gyoje', { replace: true });
    } catch (e) {
      toast(e instanceof Error ? e.message : '보내지 못했어요');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page" style={{ paddingBottom: 40 }}>
      <PageHead back title="토요교제록" eyebrow="고등부 전체" />

      <section className="card stack">
        <div className="field"><label htmlFor="gd">날짜</label><input id="gd" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <div className="field">
          <label htmlFor="gp">사진 (최대 10장)</label>
          <input id="gp" type="file" accept="image/*" multiple className="input" onChange={(e) => setPhotos([...photos, ...(e.target.files ?? [])].slice(0, 10))} />
          {photos.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
              {previews.map((src, k) => (
                <div key={src} style={{ position: 'relative' }}>
                  <img src={src} alt={`선택한 사진 ${k + 1}`} style={{ width: '100%', aspectRatio: '1', objectFit: 'cover', borderRadius: 12, display: 'block' }} />
                  <button type="button" className="btn grey sm" style={{ position: 'absolute', top: 4, right: 4, padding: '2px 8px' }} onClick={() => setPhotos(photos.filter((_, i) => i !== k))} aria-label={`사진 ${k + 1} 빼기`}>빼기</button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="card stack">
        <div className="row between"><h3>참석 체크</h3><span className="small muted num">{present} / {total}명</span></div>
        {roster.length === 0 && <span className="small muted">명단을 불러오는 중이에요.</span>}
        {roster.map(([cid, names]) => (
          <div key={cid}>
            <div className="tiny muted" style={{ marginBottom: 6 }}>{className(cid)}</div>
            <div className="chips" style={{ flexWrap: 'wrap' }}>
              {names.map((n) => <button key={n.key} className="chip" style={{ background: attend[n.key] ? undefined : 'var(--sunk)' }} aria-pressed={!!attend[n.key]} onClick={() => setAttend({ ...attend, [n.key]: !attend[n.key] })}>{n.name}</button>)}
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
        <h3>기도부탁 (사람별)</h3>
        {prayers.map((p, i) => (
          <div key={i} className="row">
            <input className="input" style={{ width: 96 }} value={p.name} placeholder="이름" aria-label="이름" list="gyoje-names" onChange={(e) => setPrayers(prayers.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} />
            <input className="input" value={p.text} placeholder="기도부탁" aria-label="기도부탁" onChange={(e) => setPrayers(prayers.map((x, k) => (k === i ? { ...x, text: e.target.value } : x)))} />
          </div>
        ))}
        <datalist id="gyoje-names">{roster.flatMap(([, l]) => l).map((n) => <option key={n.key} value={n.name} />)}</datalist>
        <button className="btn grey sm" style={{ alignSelf: 'flex-start' }} onClick={() => setPrayers([...prayers, { name: '', text: '' }])}><Icon name="plus" /> 사람 추가</button>
        <span className="tiny muted">승인되면 한 줄씩 기도제목 탭에 올라가요.</span>
      </section>

      <button className="btn full" disabled={busy || !word.trim() || !body.trim()} onClick={submit}>{busy ? '보내는 중…' : '선생님께 승인 요청'}</button>
      <p className="tiny muted" style={{ margin: 0, textAlign: 'center' }}>승인되면 깨사모 중고등부 게시판에 {s.user!.username} 이름으로 올라가요.</p>
    </main>
  );
}
