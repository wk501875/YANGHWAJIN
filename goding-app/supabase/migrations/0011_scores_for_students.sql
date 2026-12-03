-- 학생 화면의 분반 점수가 공식 순위와 달랐던 문제.
-- class_scores는 보는 사람 권한으로 계산되는데, 학생은 명단(roster)을 읽을 수 없어 분반 인원이 0으로 잡혔다.
-- (가입자 수만으로 나눠 참여 비율이 부풀고, 가입자가 없는 분반은 순위에서 빠졌다.)
-- 분반별 명단 학생 수만 알려 주는 함수를 두고 점수 계산이 그것을 쓴다. 이름은 노출하지 않는다.

create or replace function roster_student_count(p_class text) returns bigint
language sql stable security definer set search_path = public as $$
  select count(*) from roster r where r.class_id = p_class and r.kind = 'student';
$$;
revoke all on function roster_student_count(text) from public, anon;
grant execute on function roster_student_count(text) to authenticated;

create or replace function class_scores_for(m date)
returns table (class_id text, name text, members bigint, avg_chapters numeric, avg_shares numeric, avg_study_hours numeric,
               participating_read bigint, participating_study bigint, avg_bonus_hours numeric)
language sql stable as $$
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

-- 주간 요약 문구: 분반 점수가 모두 0일 때(월초)는 순위를 빼고, 공부를 안 했으면 "0.0시간"을 쓰지 않는다.
create or replace function weekly_digest(dry boolean default false)
returns table (user_id uuid, title text, body text)
language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Seoul')::date; ws date; we date;
begin
  ws := date_trunc('week', today)::date; we := ws + 6;
  if not dry then
    insert into job_runs (kind, day) values ('weekly', today) on conflict do nothing;
    if not found then return; end if;
  end if;
  return query
    with rk as (select x.class_id, x.rk, x.score from class_ranking(date_trunc('month', today)::date, 'word') x),
    mine as (
      select p.id, p.class_id,
        (select count(*) from reading_logs r where r.user_id = p.id and r.day between ws and we) as ch,
        (select coalesce(sum(s.seconds), 0) from study_days s where s.user_id = p.id and s.day between ws and we) as sec
      from profiles p where p.approved and p.role in ('student', 'officer')
    )
    select m.id, '이번 주 요약'::text,
      case when m.ch = 0 and m.sec < 600 then '이번 주는 기록이 없어요. 새 주도 한 장부터 다시 시작해 봐요'
           else concat_ws(' · ',
                  case when m.ch > 0 then '말씀 ' || m.ch || '장' end,
                  case when m.sec >= 600 then '공부 ' || round(m.sec / 3600.0, 1) || '시간' end,
                  case when rk.score > 0 then '우리 반 말씀왕 ' || rk.rk || '위' end) end
    from mine m left join rk on rk.class_id = m.class_id
    union all
    select s.id, '이번 주 읽기 현황'::text,
      case when z.n = 0 then '모든 학생이 이번 주에 한 번 이상 읽었어요'
           else '이번 주 한 번도 안 읽은 학생이 ' || z.n || '명 있어요. 관리자 홈에서 확인해요' end
    from profiles s,
      lateral (select count(*) as n from profiles p where p.approved and p.role in ('student', 'officer') and p.class_id is not null
               and not exists (select 1 from reading_logs r where r.user_id = p.id and r.day between ws and we)) z
    where s.approved and s.role in ('teacher', 'admin')
      and exists (select 1 from profiles q where q.approved and q.role in ('student', 'officer') and q.class_id is not null);
  if not dry then
    insert into notifications (user_id, kind, title, body, link)
    select d.user_id, 'weekly', d.title, d.body, case when d.title = '이번 주 요약' then '/' else '/more/admin' end
    from weekly_digest(true) d;
  end if;
end $$;
