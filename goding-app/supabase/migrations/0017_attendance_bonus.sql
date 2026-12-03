-- 말씀왕에 출석 보너스: 토요교제·주일에 출석하면 말씀을 듣는 것이므로 1회 출석마다 2점.
-- 출석은 구글 출석부가 원본이고, attendance 함수(action 'sync')가 매시간 이번 달·지난달을 이 표로 옮긴다.
-- 말씀왕 = (1인 평균 읽은 장 + 1인 평균 공유 + 1인 평균 출석 보너스) × 참여 비율

create table if not exists attendance_marks (
  day date not null,
  kind text not null check (kind in ('sat', 'sun')),
  name text not null,
  class_id text not null references classes(id),
  primary key (day, kind, name, class_id)
);
alter table attendance_marks enable row level security;
drop policy if exists "attendance staff read" on attendance_marks;
create policy "attendance staff read" on attendance_marks for select using (is_staff());
revoke all on attendance_marks from anon;

drop function if exists class_ranking(date, text);
drop view if exists class_scores;
drop function if exists class_scores_for(date);

create function class_scores_for(m date)
returns table(class_id text, name text, members bigint, avg_chapters numeric, avg_shares numeric, avg_study_hours numeric,
              participating_read bigint, participating_study bigint, avg_bonus_hours numeric, avg_attend_bonus numeric)
language sql stable security definer set search_path = public as $$
with rng as (select date_trunc('month', m)::date as start, (date_trunc('month', m) + interval '1 month')::date as stop),
members as (
  select p.id, p.class_id from profiles p where p.approved and p.role in ('student', 'officer') and p.class_id is not null
),
sizes as (
  select c.id as class_id,
    greatest(roster_student_count(c.id),
             (select count(*) from members mb where mb.class_id = c.id)) as size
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
  count(*) filter (where st.days >= 4),
  coalesce(sum(coalesce(st.bonus, 0)) / nullif(max(sz.size), 0), 0),
  coalesce(max(att.pts) / nullif(max(sz.size), 0), 0)
from classes c
join sizes sz on sz.class_id = c.id
left join members mb on mb.class_id = c.id
left join reads on reads.user_id = mb.id
left join sh on sh.user_id = mb.id
left join st on st.user_id = mb.id
left join att on att.class_id = c.id
group by c.id, c.name;
$$;

create view class_scores with (security_invoker = true) as
  select * from class_scores_for((date_trunc('month', (now() at time zone 'Asia/Seoul')))::date);

create function class_ranking(m date, cat text)
returns table(class_id text, score numeric, part numeric, rk integer, tie boolean)
language sql stable as $$
  with s as (
    select c.class_id,
      case cat when 'word' then (round(c.avg_chapters, 1) + round(c.avg_shares, 1) + round(c.avg_attend_bonus, 1)) * c.participating_read::numeric / c.members
               else (round(c.avg_study_hours, 1) + round(c.avg_bonus_hours, 1)) * c.participating_study::numeric / c.members end as score,
      (case cat when 'word' then c.participating_read else c.participating_study end)::numeric / c.members as part
    from class_scores_for(m) c where c.members > 0
  ), r as (
    select s.*, row_number() over (order by s.score desc, s.part desc, s.class_id) as rk from s
  )
  select r.class_id, r.score, r.part, r.rk::int,
    exists (select 1 from r r2 where r2.rk = 2 and r2.score = r.score and r2.part = r.part) and r.rk = 1
  from r;
$$;

revoke all on function class_scores_for(date) from public, anon;
revoke all on function class_ranking(date, text) from public, anon;
grant execute on function class_scores_for(date) to authenticated, service_role;
grant execute on function class_ranking(date, text) to authenticated, service_role;
revoke all on class_scores from anon;
grant select on class_scores to authenticated, service_role;

-- 매시간 출석부 → attendance_marks (attendance 함수가 x-push-secret로 확인)
select cron.unschedule('attendance-sync') where exists (select 1 from cron.job where jobname = 'attendance-sync');
select cron.schedule('attendance-sync', '17 * * * *', $cron$
  select net.http_post(
    url := replace((select value from app_secrets where key = 'sync_url'), 'board-sync', 'attendance'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', (select value from app_secrets where key = 'push_secret')),
    body := '{"action":"sync"}'::jsonb,
    timeout_milliseconds := 30000)  -- 출석부 읽기에 몇 초 걸려 기본 5초로는 짧다
  where exists (select 1 from app_secrets where key = 'sync_url');
$cron$);
