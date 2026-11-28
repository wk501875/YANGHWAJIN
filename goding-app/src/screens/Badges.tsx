import { useApp, useDerived } from '../store/AppStore';
import { PageHead } from '../components/ui';

const READ = [10, 30, 50, 100, 200, 300, 365];
const HOURS = [10, 50, 100, 300, 500, 1000];

const GRADS = {
  warm: ['linear-gradient(135deg,#ffb36b,#ff4f8b)', 'linear-gradient(135deg,#ff8a5c,#ff3d6e)', 'linear-gradient(135deg,#ffc83d,#ff7a1a)'],
  blue: ['linear-gradient(135deg,#7dd3fc,#3b82f6)', 'linear-gradient(135deg,#a78bfa,#6d28d9)', 'linear-gradient(135deg,#5eead4,#0d9488)'],
};


function Medal({ label, sub, on, tone }: { label: string; sub: string; on: boolean; tone: 'warm' | 'blue' }) {
  const bg = GRADS[tone][[...label].reduce((n, c) => n + c.charCodeAt(0), 0) % 3];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, textAlign: 'center' }}>
      <span className={`sticker ${on ? '' : 'locked'}`} style={{ background: bg }}>{on ? label : '?'}</span>
      <span className="tiny" style={{ color: on ? 'var(--ink)' : 'var(--muted)', fontWeight: on ? 700 : 400 }}>{sub}</span>
    </div>
  );
}

export function Badges() {
  const { s } = useApp();
  const { streak } = useDerived();
  const next = READ.find((n) => n > streak);
  const hours = s.study.totalHours;
  return (
    <main className="page">
      <PageHead back title="내 배지" />
      <section className="hero" style={{ textAlign: 'center' }}>
        <div style={{ fontSize: 44 }} aria-hidden="true">🏅</div>
        <div className="display" style={{ fontSize: 24 }}>모은 배지 {READ.filter((n) => streak >= n).length + HOURS.filter((n) => hours >= n).length + 1}개</div>
        <div className="small" style={{ opacity: .9 }}>{next ? `${next}일 연속까지 ${next - streak}일 남았어요` : '맥체인 연속 배지를 모두 모았어요!'}</div>
      </section>
      <section className="card stack">
        <div className="row between"><h3 style={{ margin: 0, fontSize: 15 }}>맥체인</h3><span className="small muted">연속 {streak}일{next ? ` · ${next}일까지 ${next - streak}일` : ''}</span></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
          {READ.map((n) => <Medal key={n} tone="warm" on={streak >= n} label={n === 365 ? '1년' : String(n)} sub={n === 365 ? '1년 연속' : `${n}일 연속`} />)}
          <Medal tone="warm" on={false} label="완독" sub="1년 표 완독" />
        </div>
      </section>
      <section className="card stack">
        <div className="row between"><h3 style={{ margin: 0, fontSize: 15 }}>공부</h3><span className="small muted">누적 {hours}시간 · 쉬는 시간 성경 {s.study.breaks}/100</span></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
          {HOURS.map((n) => <Medal key={n} tone="blue" on={hours >= n} label={`${n}h`} sub={`누적 ${n}시간`} />)}
          <Medal tone="blue" on label="7일" sub="7일 연속" />
          <Medal tone="blue" on={false} label="30일" sub="30일 연속" />
          <Medal tone="blue" on={s.study.breaks >= 100} label="쉼표" sub="말씀 쉼표 100번" />
        </div>
      </section>
      <p className="tiny muted" style={{ margin: '0 4px' }}>100일, 1년, 완독, 500시간, 1000시간 배지는 받으면 피드에도 소개돼요.</p>
    </main>
  );
}
