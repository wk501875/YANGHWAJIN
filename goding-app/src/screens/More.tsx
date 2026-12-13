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
  if (u.role === 'teacher' || u.role === 'admin') {
    items.push(['/more/teacher', 'chat', '교사 게시판', '선생님들끼리 · 교제 게임']);
    items.push(['/more/attendance', 'check', '출석 체크', '토요교제 · 주일 출석부에 바로 표시']);
    items.push(['/more/admin', 'shield', '관리자 홈', '승인 · 학생 현황 · 시상']);
  }

  return (
    <main className="page">
      <PageHead title="더보기" />
      <section className="card tight row">
        <Avatar name={u.username} src={u.avatar} size={56} />
        <div className="f1 min0">
          <div className="bold fs17">{l.main}</div>
          <div className="small muted">{l.sub || u.churchname} · 연속 {streak}일</div>
        </div>
      </section>
      <section className="card menu">
        {items.map(([to, icon, title, sub]) => (
          <Link key={to} to={to} className="list-row nodeco inherit">
            <span className="icon-tile"><Icon name={icon} size={20} /></span>
            <span className="f1"><span className="bold">{title}</span><span className="tiny muted block">{sub}</span></span>
            <span className="muted">›</span>
          </Link>
        ))}
      </section>
      <button className="btn soft" onClick={signOut}><Icon name="logout" /> 로그아웃</button>
    </main>
  );
}
