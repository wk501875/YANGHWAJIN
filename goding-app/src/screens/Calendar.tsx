import { useState } from 'react';
import * as data from '../api/data';
import { useApp } from '../store/AppStore';
import { useRemote } from '../lib/useRemote';
import { dateKey } from '../lib/mccheyne';
import { ConfirmButton, PageHead, WEEKDAYS } from '../components/ui';

const SRC: Record<data.CalEvent['source'], [string, string]> = { app: ['고등부', 'blue'], church: ['교회', ''], jbch: ['선교회', 'green'], exam: ['시험', 'red'] };

export function Calendar() {
  const { s, toast } = useApp();
  const staff = s.user!.role === 'teacher' || s.user!.role === 'admin';
  const from = dateKey(new Date());
  const to = (() => { const d = new Date(); d.setMonth(d.getMonth() + 3); return dateKey(d); })();
  const list = useRemote(() => data.calendar(from, to, s.exams), [], [s.exams.length]);
  const [title, setTitle] = useState('');
  const [d1, setD1] = useState('');
  const [d2, setD2] = useState('');
  const [adding, setAdding] = useState(false);

  async function add() {
    try { await data.addEvent(title.trim(), d1, d2 || undefined); toast('일정을 등록했어요'); setTitle(''); setD1(''); setD2(''); setAdding(false); list.reload(); }
    catch (e) { toast(e instanceof Error ? e.message : '등록하지 못했어요'); }
  }

  let lastMonth = '';
  return (
    <main className="page">
      <PageHead back title="고등부 달력" />
      {staff && (adding ? (
        <section className="card stack">
          <div className="field"><label htmlFor="et">일정</label><input id="et" className="input" placeholder="예: 겨울 수련회" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <div className="grid2">
            <div className="field"><label htmlFor="e1">시작</label><input id="e1" type="date" className="input" value={d1} onChange={(e) => setD1(e.target.value)} /></div>
            <div className="field"><label htmlFor="e2">끝 (선택)</label><input id="e2" type="date" className="input" value={d2} onChange={(e) => setD2(e.target.value)} /></div>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn" style={{ flex: 1 }} disabled={!title.trim() || !d1 || (!!d2 && d2 < d1)} onClick={add}>등록</button>
            <button className="btn grey" onClick={() => setAdding(false)}>취소</button>
          </div>
        </section>
      ) : <button className="btn soft full" onClick={() => setAdding(true)}>일정 등록 (교사)</button>)}

      <section className="card" style={{ padding: '6px 20px' }}>
        {!list.loading && list.data.length === 0 && <div className="empty">앞으로 3개월 동안 등록된 일정이 없어요.</div>}
        {list.data.map((e, i) => {
          const d = new Date(`${e.date}T00:00:00`);
          const month = `${d.getFullYear()}년 ${d.getMonth() + 1}월`;
          const head = month !== lastMonth; lastMonth = month;
          return (
            <div key={`${e.date}-${e.title}-${i}`}>
              {head && <div className="tiny muted bold" style={{ padding: '14px 0 4px' }}>{month}</div>}
              <div className="list-row">
                <div style={{ width: 44, textAlign: 'center' }}>
                  <div className="mid num" style={{ fontSize: 22 }}>{d.getDate()}</div>
                  <div className="tiny muted">{WEEKDAYS[d.getDay()]}</div>
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="bold">{e.title}</div>
                  {e.endDate && <div className="tiny muted">~ {Number(e.endDate.slice(5, 7))}/{Number(e.endDate.slice(8))}</div>}
                </div>
                <span className={`tag ${SRC[e.source][1]}`}>{SRC[e.source][0]}</span>
                {staff && e.source === 'app' && e.id && <ConfirmButton label="삭제" confirmLabel="정말 삭제" onConfirm={() => data.deleteEvent(e.id!).then(() => { toast('일정을 지웠어요'); list.reload(); }).catch((x) => toast(x.message))} />}
              </div>
            </div>
          );
        })}
      </section>
      <p className="tiny muted" style={{ margin: '0 6px' }}>고등부 일정은 선생님이 등록하고, 교회 일정은 일산교회 홈페이지(중고등부·교회 전체), 선교회 일정은 일산교회에서 열리는 집회를 보여 줘요.</p>
    </main>
  );
}
