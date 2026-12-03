-- 개인 공부 순위는 선생님만: 학생은 다른 학생의 공부 기록(study_days)을 읽지 못하게 한다.
-- 단, "지금 공부 중" 목록은 모두에게 보이도록 오늘 타이머가 켜져 있는 행만 회원 전체에 연다.

-- 분반 점수는 학생 화면에서도 계산돼야 하므로, 집계 함수는 소유자 권한으로 실행한다.
-- (분반별 평균만 돌려주고 개인 기록은 내보내지 않는다.)
alter function class_scores_for(date) security definer set search_path = public;

drop policy if exists "study read" on study_days;
create policy "study read" on study_days for select using (
  user_id = auth.uid()
  or is_staff()
  or (is_member() and running_since is not null and day = (now() at time zone 'Asia/Seoul')::date)
);

-- 주간 개인 순위 뷰: 선생님·관리자는 전체, 그 외에는 자기 행만.
-- (오늘 타이머가 켜진 행은 회원 전체에 열려 있으므로 정책만으로는 부분 순위가 보일 수 있어 뷰에서도 막는다.)
create or replace view weekly_study with (security_invoker = true) as
with w as (select date_trunc('week', (now() at time zone 'Asia/Seoul'))::date as start)
select p.id as user_id, p.name, p.class_id, p.role, p.title,
  coalesce(sum(s.seconds), 0) / 3600.0 as hours
from profiles p
join study_days s on s.user_id = p.id
cross join w
where s.day >= w.start and p.approved and p.role in ('student', 'officer')
  and (is_staff() or p.id = auth.uid())
group by p.id, p.name, p.class_id, p.role, p.title;
revoke all on weekly_study from anon;
