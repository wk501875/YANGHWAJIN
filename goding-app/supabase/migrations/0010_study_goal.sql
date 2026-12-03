-- 공부 목표 + 목표 달성 보너스, 공부 시간 집계 보완.
--  * 하루 목표(goal_sec, 최소 1시간)는 그날 행에 기록한다. 목표를 바꿔도 지난 날은 그대로.
--  * 목표 시간을 채운 날은 하루 0.5시간 보너스. 열공왕 = (1인 평균 공부 시간 + 1인 평균 보너스) × 참여 비율.
--  * 하루 10분 이상 공부해야 "공부한 날"로 세어 참여(월 4일)에 들어간다. (이전: 1초만 해도 1일)
--  * 서버가 올라오는 공부 시간을 걸러낸다 (아래 trigger).

alter table study_days add column if not exists goal_sec int check (goal_sec between 3600 and 43200);

create or replace function study_days_guard() returns trigger language plpgsql as $$
declare
  day_start timestamptz := (new.day::timestamp at time zone 'Asia/Seoul');
  since_open numeric := extract(epoch from now() - day_start);
  elapsed numeric;
begin
  if tg_op = 'INSERT' then
    -- 처음 올리는 값은 그날 0시부터 지금까지 흐른 시간을 넘을 수 없다.
    new.seconds := least(new.seconds, greatest(0, since_open + 120)::int);
  else
    -- 이전 저장 이후 실제로 흐른 시간만큼만 늘 수 있고, 줄어들지는 않는다 (다른 기기가 낮은 값으로 덮어써도 안전).
    elapsed := extract(epoch from now() - coalesce(old.last_seen, day_start));
    new.seconds := greatest(old.seconds, least(new.seconds, old.seconds + greatest(0, elapsed) + 120))::int;
    -- 공부를 시작한 날은 목표를 높일 수는 있어도 낮출 수 없다. 값이 안 오면 그대로 둔다.
    if new.goal_sec is null then new.goal_sec := old.goal_sec;
    elsif old.goal_sec is not null and old.seconds > 0 and new.goal_sec < old.goal_sec then new.goal_sec := old.goal_sec;
    end if;
  end if;
  new.last_seen := now();
  return new;
end $$;
drop trigger if exists study_days_guard on study_days;
create trigger study_days_guard before insert or update on study_days for each row execute function study_days_guard();

-- 분반 점수 (avg_bonus_hours 추가). 반환 형태가 바뀌어 함수를 새로 만들고 뷰도 다시 만든다.
drop function if exists class_scores_for(date) cascade;
create function class_scores_for(m date)
returns table (class_id text, name text, members bigint, avg_chapters numeric, avg_shares numeric, avg_study_hours numeric,
               participating_read bigint, participating_study bigint, avg_bonus_hours numeric)
language sql stable as $$
with rng as (select date_trunc('month', m)::date as start, (date_trunc('month', m) + interval '1 month')::date as stop),
members as (
  select p.id, p.class_id from profiles p where p.approved and p.role in ('student', 'officer') and p.class_id is not null
),
sizes as (
  select c.id as class_id,
    greatest((select count(*) from roster r where r.class_id = c.id and r.kind = 'student'),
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
)
select c.id, c.name,
  max(sz.size),
  coalesce(sum(coalesce(reads.chapters, 0)) / nullif(max(sz.size), 0), 0),
  coalesce(sum(coalesce(sh.n, 0)) / nullif(max(sz.size), 0), 0),
  coalesce(sum(coalesce(st.hours, 0)) / nullif(max(sz.size), 0), 0),
  count(*) filter (where reads.days >= 4),
  count(*) filter (where st.days >= 4),
  coalesce(sum(coalesce(st.bonus, 0)) / nullif(max(sz.size), 0), 0)
from classes c
join sizes sz on sz.class_id = c.id
left join members mb on mb.class_id = c.id
left join reads on reads.user_id = mb.id
left join sh on sh.user_id = mb.id
left join st on st.user_id = mb.id
group by c.id, c.name;
$$;

create or replace view class_scores with (security_invoker = true) as
  select * from class_scores_for((date_trunc('month', (now() at time zone 'Asia/Seoul')))::date);
revoke all on class_scores from anon;
grant select on class_scores to authenticated;

create or replace function class_ranking(m date, cat text)
returns table (class_id text, score numeric, part numeric, rk int, tie boolean)
language sql stable as $$
  with s as (
    select c.class_id,
      case cat when 'word' then (round(c.avg_chapters, 1) + round(c.avg_shares, 1)) * c.participating_read::numeric / c.members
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
