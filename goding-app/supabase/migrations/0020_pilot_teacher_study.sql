-- 시범 운영 기간: 선생님 공부 시간도 열공왕(분반 점수)과 주간 공부 순위에 넣는다.
-- app_config의 'pilot_teacher_study'가 '1'일 때만. 시범이 끝나면 지우거나 '0'으로 바꾸면 원래대로 돌아간다.
-- 말씀왕(성경 읽기·공유)과 반 인원 수는 그대로 학생만 센다.

insert into app_config (key, value) values ('pilot_teacher_study', '1')
  on conflict (key) do update set value = excluded.value;

create or replace function pilot_teacher_study() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select value = '1' from app_config where key = 'pilot_teacher_study'), false);
$$;
revoke all on function pilot_teacher_study() from public, anon;
grant execute on function pilot_teacher_study() to authenticated, service_role;

create or replace function class_scores_for(m date)
returns table(class_id text, name text, members bigint, avg_chapters numeric, avg_shares numeric, avg_study_hours numeric,
              participating_read bigint, participating_study bigint, avg_bonus_hours numeric, avg_attend_bonus numeric)
language sql stable security definer set search_path = public as $$
with rng as (select date_trunc('month', m)::date as start, (date_trunc('month', m) + interval '1 month')::date as stop),
members as (
  select p.id, p.class_id, p.role = 'teacher' as teacher from profiles p
  where p.approved and p.class_id is not null
    and (p.role in ('student', 'officer') or (p.role = 'teacher' and pilot_teacher_study()))
),
sizes as (
  select c.id as class_id,
    greatest(roster_student_count(c.id),
             (select count(*) from members mb where mb.class_id = c.id and not mb.teacher)) as size
  from classes c
),
reads as (select r.user_id, count(*) as chapters, count(distinct r.day) as days from reading_logs r, rng where r.day >= rng.start and r.day < rng.stop group by r.user_id),
sh as (select s.user_id, count(*) as n from shares s, rng where s.day >= rng.start and s.day < rng.stop group by s.user_id),
st as (
  select s.user_id, sum(s.seconds) / 3600.0 as hours,
    count(*) filter (where s.seconds >= 600) as days,
    count(*) filter (where s.goal_sec is not null and s.seconds >= s.goal_sec) * 0.5 as bonus
  from study_days s, rng where s.day >= rng.start and s.day < rng.stop group by s.user_id
),
att as (select a.class_id, count(*) * 2 as pts from attendance_marks a, rng where a.day >= rng.start and a.day < rng.stop group by a.class_id)
select c.id, c.name,
  max(sz.size),
  coalesce(sum(coalesce(reads.chapters, 0)) / nullif(max(sz.size), 0), 0),
  coalesce(sum(coalesce(sh.n, 0)) / nullif(max(sz.size), 0), 0),
  coalesce(sum(coalesce(st.hours, 0)) / nullif(max(sz.size), 0), 0),
  count(*) filter (where reads.days >= 4),
  least(count(*) filter (where st.days >= 4), max(sz.size)),
  coalesce(sum(coalesce(st.bonus, 0)) / nullif(max(sz.size), 0), 0),
  coalesce(max(att.pts) / nullif(max(sz.size), 0), 0)
from classes c
join sizes sz on sz.class_id = c.id
left join members mb on mb.class_id = c.id
left join reads on reads.user_id = mb.id and not mb.teacher
left join sh on sh.user_id = mb.id and not mb.teacher
left join st on st.user_id = mb.id
left join att on att.class_id = c.id
group by c.id, c.name;
$$;

create or replace view weekly_study with (security_invoker = true) as
with w as (select date_trunc('week', (now() at time zone 'Asia/Seoul'))::date as start)
select p.id as user_id, p.name, p.class_id, p.role, p.title,
  coalesce(sum(s.seconds), 0) / 3600.0 as hours
from profiles p
join study_days s on s.user_id = p.id
cross join w
where s.day >= w.start and p.approved
  and (p.role in ('student', 'officer') or (p.role = 'teacher' and pilot_teacher_study()))
  and (is_staff() or p.id = auth.uid())
group by p.id, p.name, p.class_id, p.role, p.title;
revoke all on weekly_study from anon;
