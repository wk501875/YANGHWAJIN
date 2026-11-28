import { Link } from 'react-router-dom';
import { personOf, useApp, useDerived } from '../store/AppStore';
import { Icon } from '../components/Icon';
import { Avatar, nameLabel, PageHead } from '../components/ui';

export function More() {
  const { s, signOut } = useApp();
  const { streak } = useDerived();
  const u = s.user!;
  const l = nameLabel(personOf(u));
  const items: Array<[string, string, string, string]> = [
    ['/more/badges', 'medal', '내 배지', '맥체인 · 공부 배지'],
    ['/more/name', 'tag', '앱 이름 정하기', '후보 제출 · 투표'],
    ['/more/suggest', 'bulb', '기능 건의', '이런 기능 있으면 좋겠어요'],
    ['/more/calendar', 'calendar', '고등부 달력', '고등부 · 교회 · 선교회 일정'],
    ['/notifications', 'bell', '알림', '알림함과 휴대폰 알림 켜기'],
  ];
  if (u.role !== 'student') items.push(['/more/officer', 'users', '임원 게시판', '임원과 교사만 볼 수 있어요']);
  if (u.role === 'teacher' || u.role === 'admin') items.push(['/more/admin', 'shield', '관리자 홈', '승인 · 학생 현황 · 시상']);

  return (
    <main className="page">
      <PageHead title="더보기" />
      <section className="card row" style={{ padding: 18 }}>
        <Avatar name={u.username} src={u.avatar} size={56} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="bold" style={{ fontSize: 17 }}>{l.main}</div>
          <div className="small muted">{l.sub || u.churchname} · 연속 {streak}일</div>
        </div>
      </section>
      <section className="card" style={{ padding: '4px 18px' }}>
        {items.map(([to, icon, title, sub]) => (
          <Link key={to} to={to} className="list-row" style={{ textDecoration: 'none', color: 'inherit' }}>
            <span style={{ width: 38, height: 38, borderRadius: 12, background: 'var(--sunk)', display: 'grid', placeItems: 'center' }}><Icon name={icon} size={20} /></span>
            <span style={{ flex: 1 }}><span className="bold">{title}</span><span className="tiny muted" style={{ display: 'block' }}>{sub}</span></span>
            <span className="muted">›</span>
          </Link>
        ))}
      </section>
      <button className="btn soft" onClick={signOut}><Icon name="logout" /> 로그아웃</button>
    </main>
  );
}
