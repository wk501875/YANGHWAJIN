-- 분반 레이스에 분반 없는 선생님·관리자도 혼자 한 줄로 나온다 (class_id = 'solo:<사용자 id>', 1명짜리 팀).
-- 말씀왕은 늘, 열공왕은 시범 기간('pilot_teachers' = '1')에만. 출석 보너스는 출석부가 분반 기준이라 없음.
-- 시상(class_ranking·finalize_awards)은 분반끼리만 겨루도록 class_scores_for는 그대로 두고, 화면용 class_scores 뷰에만 더한다.

create or replace function solo_scores_for(m date)
returns table(class_id text, name text, members bigint, avg_chapters numeric, avg_shares numeric, avg_study_hours numeric,
              participating_read bigint, participating_study bigint, avg_bonus_hours numeric, avg_attend_bonus numeric)
language sql stable security definer set search_path = public as $$
with rng as (select date_trunc('month', m)::date as start, (date_trunc('month', m) + interval '1 month')::date as stop),
solo as (select p.id, p.name from profiles p where p.approved and p.class_id is null and p.role in ('teacher', 'admin')),
reads as (select r.user_id, count(*) as chapters, count(distinct r.day) as days from reading_logs r, rng where r.day >= rng.start and r.day < rng.stop group by r.user_id),
sh as (select s.user_id, count(*) as n from shares s, rng where s.day >= rng.start and s.day < rng.stop group by s.user_id),
st as (
  select s.user_id, sum(s.seconds) / 3600.0 as hours,
    count(*) filter (where s.seconds >= 600) as days,
    count(*) filter (where s.goal_sec is not null and s.seconds >= s.goal_sec) * 0.5 as bonus
  from study_days s, rng where s.day >= rng.start and s.day < rng.stop and pilot_teachers() group by s.user_id
)
select 'solo:' || so.id, so.name, 1::bigint,
  coalesce(reads.chapters, 0)::numeric, coalesce(sh.n, 0)::numeric, coalesce(st.hours, 0)::numeric,
  (coalesce(reads.days, 0) >= 4)::int::bigint, (coalesce(st.days, 0) >= 4)::int::bigint,
  coalesce(st.bonus, 0)::numeric, 0::numeric
from solo so
left join reads on reads.user_id = so.id
left join sh on sh.user_id = so.id
left join st on st.user_id = so.id;
$$;
revoke all on function solo_scores_for(date) from public, anon;
grant execute on function solo_scores_for(date) to authenticated, service_role;

create or replace view class_scores with (security_invoker = true) as
  select * from class_scores_for((date_trunc('month', (now() at time zone 'Asia/Seoul')))::date)
  union all
  select * from solo_scores_for((date_trunc('month', (now() at time zone 'Asia/Seoul')))::date);
revoke all on class_scores from anon;
grant select on class_scores to authenticated, service_role;
