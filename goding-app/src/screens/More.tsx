import { Link } from 'react-router-dom';
import { personOf, useApp, useDerived } from '../store/AppStore';
import { Icon } from '../components/Icon';
import { Avatar, ConfirmButton, nameLabel, PageHead } from '../components/ui';

export function More() {
  const { s, signOut } = useApp();
  const { streak } = useDerived();
  const u = s.user!;
  const l = nameLabel(personOf(u));
  const staff = u.role === 'teacher' || u.role === 'admin';
  type Item = [string, string, string, string];
  // 선생님은 매일 쓰는 도구가 먼저 보이게 묶어서 보여 줘요.
  const groups: Array<[string, Item[]]> = [];
  if (u.role !== 'student') {
    const tools: Item[] = [];
    if (staff) {
      tools.push(['/more/attendance', 'check', '출석 체크', '토요교제 · 주일 출석부에 바로 표시']);
      tools.push(['/more/admin', 'shield', '관리자 홈', '승인 · 학생 현황 · 시상']);
      tools.push(['/more/teacher', 'chat', '교사 게시판', '선생님끼리만 볼 수 있어요']);
    }
    tools.push(['/more/officer', 'users', '임원 게시판', '임원과 교사만 볼 수 있어요']);
    groups.push([staff ? '선생님' : '임원', tools]);
  }
  groups.push(['고등부', [
    ['/more/calendar', 'calendar', '고등부 달력', '고등부 · 교회 · 선교회 일정'],
    ['/notifications', 'bell', '알림', '알림함과 휴대폰 알림 켜기'],
    ...(staff ? [] : [['/more/badges', 'medal', '내 배지', '맥체인 · 공부 배지'] as Item]),
  ]]);
  groups.push(['앱', [
    ['/more/name', 'tag', '앱 이름 정하기', '후보 제출 · 투표'],
    ['/more/suggest', 'bulb', '기능 건의', '이런 기능 있으면 좋겠어요'],
  ]]);

  return (
    <main className="page">
      <PageHead title="더보기" />
      <Link to={staff ? '/more/admin' : '/more/badges'} className="card tight row nodeco inherit" aria-label={staff ? '관리자 홈 열기' : '내 배지 보기'}>
        <Avatar name={u.username} src={u.avatar} size={56} />
        <div className="f1 min0">
          <div className="bold fs17">{l.main}</div>
          <div className="small muted">{l.sub || u.churchname}{staff ? '' : ` · 맥체인 연속 ${streak}일`}</div>
        </div>
        <Icon name="next" size={18} />
      </Link>
      {groups.map(([head, items]) => (
        <section key={head} className="card menu" aria-labelledby={`g-${head}`}>
          <h2 id={`g-${head}`} className="tiny muted bold group-head">{head}</h2>
          {items.map(([to, icon, title, sub]) => (
            <Link key={to} to={to} className="list-row nodeco inherit">
              <span className="icon-tile"><Icon name={icon} size={20} /></span>
              <span className="f1"><span className="bold">{title}</span>{sub && <span className="tiny muted block">{sub}</span>}</span>
              <Icon name="next" size={18} />
            </Link>
          ))}
        </section>
      ))}
      <ConfirmButton className="linkbtn logout-link" label={<><Icon name="logout" size={18} /> 로그아웃</>} confirmLabel="정말 로그아웃할까요? 한 번 더 누르면 나가요" onConfirm={signOut} />
    </main>
  );
}
