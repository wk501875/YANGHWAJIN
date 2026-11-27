import { EVENTS } from '../api/mock';
import { useApp } from '../store/AppStore';
import { PageHead, WEEKDAYS } from '../components/ui';

const SRC = { church: ['교회 일정', 'blue'], jbch: ['선교회', 'gold'], app: ['고등부', 'warm'] } as const;

export function Calendar() {
  const { s } = useApp();
  const events = [...EVENTS, ...s.exams.map((e) => ({ date: e.start, endDate: e.end, title: '내 시험 기간', source: 'app' as const }))]
    .sort((a, b) => a.date.localeCompare(b.date));
  return (
    <main className="page">
      <PageHead back title="고등부 달력" />
      <section className="card" style={{ padding: '4px 18px' }}>
        {events.map((e, i) => {
          const d = new Date(e.date);
          return (
            <div key={i} className="list-row">
              <div style={{ width: 52, textAlign: 'center' }}>
                <div className="tiny muted">{d.getMonth() + 1}월 · {WEEKDAYS[d.getDay()]}</div>
                <div className="display num" style={{ fontSize: 22 }}>{d.getDate()}</div>
              </div>
              <div style={{ flex: 1 }}>
                <div className="bold">{e.title}</div>
                {e.endDate && <div className="tiny muted">~ {e.endDate.slice(5).replace('-', '/')}</div>}
              </div>
              <span className={`tag ${SRC[e.source][1]}`}>{SRC[e.source][0]}</span>
            </div>
          );
        })}
      </section>
      <p className="tiny muted" style={{ margin: '0 4px' }}>교회 일정은 교회 홈페이지 달력(깨사모 교회 일정 API)에서, 집회·성경강연회는 선교회 일정에서 가져와요. 지금은 예시 날짜예요.</p>
    </main>
  );
}
