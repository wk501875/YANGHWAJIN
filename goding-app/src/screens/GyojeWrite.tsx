import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import * as data from '../api/data';
import { useApp } from '../store/AppStore';
import { useRemote } from '../lib/useRemote';
import { useDraft } from '../lib/draft';
import { Icon } from '../components/Icon';
import { className, PageHead } from '../components/ui';

/** 가장 최근 토요일 (토요일이면 오늘). 교제록은 보통 토요일 밤이나 주일에 써요. */
function lastSaturday(): string {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 1) % 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function GyojeWrite() {
  const { s, toast } = useApp();
  const nav = useNavigate();
  const editId = useSearchParams()[0].get('edit'); // 수정 요청된 교제록 고치기
  const dk = editId ? `gyoje:${editId}` : 'gyoje';
  const [date, setDate, clearDate] = useDraft(`${dk}:date`, lastSaturday());
  const [word, setWord, clearWord] = useDraft(`${dk}:word`);
  const [body, setBody, clearBody] = useDraft(`${dk}:body`);
  const [attendRaw, setAttendRaw, clearAttend] = useDraft(`${dk}:attend`, '{}');
  const [prayersRaw, setPrayersRaw, clearPrayers] = useDraft(`${dk}:prayers`, '[{"name":"","text":""}]');
  const attend = useMemo(() => { try { return JSON.parse(attendRaw) as Record<string, boolean>; } catch { return {}; } }, [attendRaw]);
  const setAttend = (v: Record<string, boolean>) => setAttendRaw(JSON.stringify(v));
  const prayers = useMemo(() => { try { return JSON.parse(prayersRaw) as Array<{ name: string; text: string }>; } catch { return [{ name: '', text: '' }]; } }, [prayersRaw]);
  const setPrayers = (v: Array<{ name: string; text: string }>) => setPrayersRaw(JSON.stringify(v));
  const [photos, setPhotos] = useState<File[]>([]);
  const [keep, setKeep] = useState<string[]>([]); // 고칠 때 원래 사진
  const [previews, setPreviews] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [loadedNames, setLoadedNames] = useState<string[] | null>(null);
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
  // 고치기: 원래 내용을 한 번만 채워요 (이미 고치던 내용이 있으면 그대로)
  useEffect(() => {
    if (!editId) return;
    data.getGyojeDraft(editId).then((g) => {
      if (!g) return;
      if (!word && !body) { setDate(g.date); setWord(g.word); setBody(g.body); if (g.prayers.length) setPrayers(g.prayers); }
      setKeep(g.photos);
      setLoadedNames(g.attendeeNames);
    }).catch(() => toast('교제록을 불러오지 못했어요'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId]);
  useEffect(() => {
    if (!loadedNames || !roster.length || attendRaw !== '{}') return;
    const next: Record<string, boolean> = {};
    for (const [, l] of roster) for (const n of l) if (loadedNames.includes(n.name)) next[n.key] = true;
    setAttend(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedNames, roster]);
  const allNames = useMemo(() => new Set(roster.flatMap(([, l]) => l.map((n) => n.name))), [roster]);
  const total = roster.reduce((n, [, l]) => n + l.length, 0);
  const missing = !word.trim() ? '교제 말씀을 적어 주세요' : !body.trim() ? '교제 내용을 적어 주세요' : '';
  const present = Object.values(attend).filter(Boolean).length;

  async function submit() {
    setTried(true);
    if (missing) { document.getElementById(!word.trim() ? 'gw' : 'gb')?.focus(); return; }
    setBusy(true);
    try {
      const picked = roster.flatMap(([, l]) => l).filter((n) => attend[n.key]);
      const g = { date, word, body, attendees: picked.flatMap((n) => (n.id ? [n.id] : [])), attendeeNames: picked.map((n) => n.name), prayers, photos };
      if (editId) await data.resubmitGyoje(editId, { ...g, keep }); else await data.submitGyoje(g);
      clearWord(); clearBody(); clearDate(); clearAttend(); clearPrayers();
      toast(editId ? '고쳐서 다시 보냈어요' : '선생님께 승인 요청을 보냈어요');
      nav('/board?tab=gyoje', { replace: true });
    } catch (e) {
      toast(e instanceof Error ? e.message : '보내지 못했어요');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page no-tabbar">
      <PageHead back title={editId ? '교제록 고치기' : '토요교제록'} eyebrow="고등부 전체" />

      <section className="card stack">
        <div className="field"><label htmlFor="gd">날짜</label><input id="gd" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <div className="field">
          <span className="label-like">사진 (최대 10장{keep.length ? ` · 원래 사진 ${keep.length}장은 그대로 둬요` : ''})</span>
          <div className="thumbs">
              {keep.length + photos.length < 10 && (
                <label className="thumb empty add-photo">
                  <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { setPhotos([...photos, ...(e.target.files ?? [])].slice(0, 10 - keep.length)); e.target.value = ''; }} />
                  <Icon name="plus" /><span className="tiny">사진 추가</span>
                </label>
              )}
              {previews.map((src, k) => (
                <div className="rel" key={src}>
                  <img src={src} alt={`선택한 사진 ${k + 1}`} className="thumb" />
                  <button type="button" className="btn grey sm corner" onClick={() => setPhotos(photos.filter((_, i) => i !== k))} aria-label={`사진 ${k + 1} 빼기`}>빼기</button>
                </div>
              ))}
          </div>
        </div>
      </section>

      <section className="card stack">
        <div className="row between"><h3>참석 체크</h3><span className="small muted num" aria-live="polite">{present} / {total}명</span></div>
        {roster.length === 0 && <span className="small muted">명단을 불러오는 중이에요.</span>}
        {roster.map(([cid, names]) => (
          <div key={cid}>
            <div className="row between mb6">
              <span className="tiny muted">{className(cid)} · {names.filter((n) => attend[n.key]).length}/{names.length}</span>
              {(() => {
                const all = names.every((n) => attend[n.key]);
                return <button type="button" className="linkbtn tiny" onClick={() => setAttend({ ...attend, ...Object.fromEntries(names.map((n) => [n.key, !all])) })}>{all ? '모두 빼기' : '모두 참석'}</button>;
              })()}
            </div>
            <div className="chips wrap">
              {names.map((n) => <button key={n.key} className="chip" aria-pressed={!!attend[n.key]} onClick={() => setAttend({ ...attend, [n.key]: !attend[n.key] })}>{n.name}</button>)}
            </div>
          </div>
        ))}
        <span className="tiny muted">선생님이 승인하면 체크한 학생이 구글 출석부의 그 토요일 칸에 참석으로 표시돼요.</span>
      </section>

      <section className="card stack">
        <div className="field"><label htmlFor="gw">교제 말씀</label><input id="gw" className="input" placeholder="예: 히브리서 3:1-6" value={word} onChange={(e) => setWord(e.target.value)} />{tried && !word.trim() && <span className="tiny danger">교제 말씀을 적어 주세요</span>}</div>
        <div className="field"><label htmlFor="gb">교제 내용</label><textarea id="gb" className="input" value={body} onChange={(e) => setBody(e.target.value)} />{tried && word.trim() && !body.trim() && <span className="tiny danger">교제 내용을 적어 주세요</span>}</div>
      </section>

      <section className="card stack">
        <h3>기도부탁 (사람별)</h3>
        {prayers.map((p, i) => (
          <div key={i} className="stack g4">
            <div className="row g8">
              <input className="input prayer-name" value={p.name} placeholder="이름" aria-label={`${i + 1}번째 이름`} list="gyoje-names" onChange={(e) => setPrayers(prayers.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} />
              <input className="input f1 min0" value={p.text} placeholder="기도부탁" aria-label={`${i + 1}번째 기도부탁`} onChange={(e) => setPrayers(prayers.map((x, k) => (k === i ? { ...x, text: e.target.value } : x)))} />
              {prayers.length > 1 && <button type="button" className="circle-btn" aria-label={`${i + 1}번째 줄 지우기`} onClick={() => setPrayers(prayers.filter((_, k) => k !== i))}><Icon name="close" size={18} /></button>}
            </div>
            {p.name.trim() && roster.length > 0 && !allNames.has(p.name.trim()) && <span className="tiny muted">명단에 없는 이름이에요. 맞는지 확인해 주세요.</span>}
          </div>
        ))}
        <datalist id="gyoje-names">{roster.flatMap(([, l]) => l).map((n) => <option key={n.key} value={n.name} />)}</datalist>
        <button className="btn grey sm self-start" onClick={() => setPrayers([...prayers, { name: '', text: '' }])}><Icon name="plus" /> 사람 추가</button>
        <span className="tiny muted">승인되면 한 줄씩 앱 기도제목 탭에 "기도 부탁 · 이름"으로 올라가요.</span>
      </section>

      {tried && missing && <p className="tiny danger m0 center">{missing}</p>}
      <button className="btn full" disabled={busy} onClick={submit}>{busy ? '보내는 중…' : editId ? '고쳐서 다시 보내기' : '선생님께 승인 요청'}</button>
      <p className="tiny muted m0 center">승인되면 깨사모 중고등부 게시판에 {s.user!.username} 이름으로 올라가요.</p>
    </main>
  );
}
