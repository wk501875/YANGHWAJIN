import { Fragment, useState } from 'react';
import * as data from '../api/data';
import { useApp } from '../store/AppStore';
import { useRemote } from '../lib/useRemote';
import { dateKey } from '../lib/mccheyne';
import { ConfirmButton, PageHead, WEEKDAYS } from '../components/ui';
import { Icon } from '../components/Icon';

const SRC: Record<data.CalEvent['source'], [string, string]> = { app: ['고등부', 'blue'], church: ['교회', 'purple'], jbch: ['선교회', 'green'], exam: ['시험', 'red'] };

export function Calendar() {
  const { s, toast } = useApp();
  const staff = s.user!.role === 'teacher' || s.user!.role === 'admin';
  const from = dateKey(new Date());
  const [months, setMonths] = useState(3); // 기본 3개월, "더 보기"로 3개월씩 늘려요
  const to = (() => { const d = new Date(); d.setMonth(d.getMonth() + months); return dateKey(d); })();
  const list = useRemote(() => data.calendar(from, to, s.exams), [] as data.CalList, [s.exams.length, months]);
  const [busy, setBusy] = useState(false);
  // 오늘 진행 중인 일정 / 앞으로 일정 사이에 "오늘" 줄을 넣어요
  const ongoing = (e: data.CalEvent) => e.date < from && (e.endDate ?? e.date) >= from;
  const firstFuture = list.data.findIndex((e) => e.date >= from);
  const [title, setTitle] = useState('');
  const [d1, setD1] = useState('');
  const [d2, setD2] = useState('');
  const [adding, setAdding] = useState(false);
  const badEnd = !!d1 && !!d2 && d2 < d1;

  async function add() {
    if (busy) return;
    setBusy(true);
    try { await data.addEvent(title.trim(), d1, d2 || undefined); toast('일정을 등록했어요'); setTitle(''); setD1(''); setD2(''); setAdding(false); list.reload(); }
    catch (e) { toast(e instanceof Error ? e.message : '등록하지 못했어요'); }
    finally { setBusy(false); }
  }

  let lastMonth = '';
  return (
    <main className="page">
      <PageHead back title="고등부 달력" right={staff && !adding ? <button className="circle-btn" aria-label="일정 등록" onClick={() => setAdding(true)}><Icon name="plus" size={20} /></button> : undefined} />
      {staff && adding && (
        <section className="card stack">
          <div className="field"><label htmlFor="et">일정</label><input id="et" className="input" placeholder="예: 겨울 수련회" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <div className="grid2">
            <div className="field"><label htmlFor="e1">시작</label><input id="e1" type="date" className="input" value={d1} onChange={(e) => setD1(e.target.value)} /></div>
            <div className="field"><label htmlFor="e2">끝 (선택)</label><input id="e2" type="date" className="input" min={d1 || undefined} value={d2} onChange={(e) => setD2(e.target.value)} aria-invalid={badEnd} /></div>
          </div>
          {badEnd && <span className="small danger">끝 날짜가 시작 날짜보다 빨라요</span>}
          <div className="row g8">
            <button className="btn f1" disabled={busy || !title.trim() || !d1 || badEnd} onClick={add}>{busy ? '등록 중…' : '등록'}</button>
            <button className="btn grey" onClick={() => setAdding(false)}>취소</button>
          </div>
        </section>
      )}

      <section className="card list">
        {list.loading && list.data.length === 0 && <div className="empty" role="status">일정을 불러오는 중…</div>}
        {list.error && <div className="empty">일정을 불러오지 못했어요 <button className="linkbtn" onClick={list.reload}>다시 시도</button></div>}
        {!list.error && !!list.data.missed?.length && <div className="small muted row g8 group-head">{list.data.missed.join(' · ')} 일정은 불러오지 못했어요 <button className="linkbtn small" onClick={list.reload}>다시 시도</button></div>}
        {!list.loading && !list.error && list.data.length === 0 && <div className="empty">앞으로 {months}개월 동안 등록된 일정이 없어요.</div>}
        {list.data.map((e, i) => {
          const d = new Date(`${e.date}T00:00:00`);
          const month = `${d.getFullYear()}년 ${d.getMonth() + 1}월`;
          const head = month !== lastMonth; lastMonth = month;
          return (
            <Fragment key={`${e.date}-${e.title}-${i}`}>
              {head && <div className="tiny muted bold group-head">{month}</div>}
              {i === firstFuture && i > 0 && <div className="today-line tiny bold">오늘</div>}
              <div className={`list-row ${e.date === from || ongoing(e) ? 'today-row' : ''}`}>
                <div className="w44 center">
                  <div className="mid num fs22">{d.getDate()}</div>
                  <div className="tiny muted">{WEEKDAYS[d.getDay()]}</div>
                </div>
                <div className="f1 min0">
                  <div className="bold">{e.title}</div>
                  {(e.endDate || e.place || ongoing(e) || e.date === from) && <div className="tiny muted">
                    {[ongoing(e) ? '진행 중' : e.date === from ? '오늘' : '', e.endDate ? `~ ${Number(e.endDate.slice(5, 7))}/${Number(e.endDate.slice(8))}` : '', e.place ?? ''].filter(Boolean).join(' · ')}
                  </div>}
                </div>
                <span className={`tag ${SRC[e.source][1]}`}>{SRC[e.source][0]}</span>
                {staff && e.source === 'app' && e.id && <ConfirmButton label="삭제" confirmLabel="정말 삭제" ariaLabel={`${e.title} 삭제`} onConfirm={() => data.deleteEvent(e.id!).then(() => { toast('일정을 지웠어요'); list.reload(); }).catch((x) => toast(x.message))} />}
              </div>
            </Fragment>
          );
        })}
        {!list.loading && !list.error && months < 12 && <button className="list-row row-btn more-row small" onClick={() => setMonths(months + 3)}>다음 3개월 더 보기</button>}
      </section>
      <p className="tiny muted hint">교회·선교회 일정은 일산교회 홈페이지에서 가져와요.</p>
    </main>
  );
}
