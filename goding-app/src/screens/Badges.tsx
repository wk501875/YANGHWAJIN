import { useApp, useDerived } from '../store/AppStore';
import { Icon } from '../components/Icon';
import { PageHead } from '../components/ui';

const READ = [10, 30, 50, 100, 200, 300, 365];
const HOURS = [10, 50, 100, 300, 500, 1000];

function Badge({ label, sub, on }: { label: string; sub: string; on: boolean }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, textAlign: 'center' }}>
      <span style={{
        width: 60, height: 60, borderRadius: 18, display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 15,
        background: on ? 'var(--accent-fill)' : 'var(--sunk)', color: on ? '#fff' : 'var(--faint)',
      }}>
        {on ? label : <Icon name="lock" size={18} />}
      </span>
      <span className="tiny" style={{ color: on ? 'var(--ink)' : 'var(--muted)', fontWeight: on ? 600 : 400 }}>{sub}</span>
    </div>
  );
}

export function Badges() {
  const { s } = useApp();
  const { streak } = useDerived();
  const next = READ.find((n) => n > streak);
  const hours = s.study.totalHours;
  const earned = READ.filter((n) => streak >= n).length + HOURS.filter((n) => hours >= n).length + (s.study.breaks >= 100 ? 1 : 0);

  return (
    <main className="page">
      <PageHead back title="내 배지" />
      <section className="card stack" style={{ gap: 6 }}>
        <span className="label">모은 배지</span>
        <span className="big num">{earned}개</span>
        <span className="small muted">{next ? `${next === 365 ? '1년' : `${next}일`} 연속까지 ${next - streak}일 남았어요` : '맥체인 연속 배지를 모두 모았어요'}</span>
      </section>
      <section className="card stack">
        <div className="row between"><h3>맥체인</h3><span className="small muted">연속 {streak}일</span></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 14 }}>
          {READ.map((n) => <Badge key={n} on={streak >= n} label={n === 365 ? '1년' : String(n)} sub={n === 365 ? '1년 연속' : `${n}일 연속`} />)}
          <Badge on={false} label="완독" sub="1년 표 완독" />
        </div>
      </section>
      <section className="card stack">
        <div className="row between"><h3>공부</h3><span className="small muted">누적 {hours}시간</span></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 14 }}>
          {HOURS.map((n) => <Badge key={n} on={hours >= n} label={`${n}h`} sub={`누적 ${n}시간`} />)}
          <Badge on={false} label="7일" sub="7일 연속 공부" />
          <Badge on={false} label="30일" sub="30일 연속 공부" />
          <Badge on={s.study.breaks >= 100} label="쉼표" sub={`쉬는 시간 성경 ${s.study.breaks}/100`} />
        </div>
      </section>
      <p className="tiny muted" style={{ margin: '0 6px' }}>100일, 1년, 완독, 500시간, 1000시간 배지는 받으면 게시판에도 소개돼요.</p>
    </main>
  );
}
