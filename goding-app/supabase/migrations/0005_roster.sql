-- 0005: 2027년 고등부 분반 편성 명단 (2026.11.24 작성).
-- Used to pre-select a student's class at sign-up, to make roster teachers teachers on approval,
-- to list every student (joined or not) for 교제록 attendance and 학생 현황, and as the class size for scores.

create table roster (
  id bigserial primary key,
  name text not null,
  sex text not null check (sex in ('형제', '자매')),
  class_id text references classes on delete cascade,
  kind text not null check (kind in ('student', 'teacher', 'staff')),
  title text,
  unique (name, class_id, kind)
);
alter table roster enable row level security;
create policy "roster read officers and staff" on roster for select using (my_role() in ('officer', 'teacher', 'admin'));
create policy "roster staff" on roster for all using (is_staff()) with check (is_staff());

-- 명단 데이터(실명)는 저장소에 올리지 않고 데이터베이스에만 넣었습니다 (supabase/private/, gitignore).

-- Sign-up: the roster entry matching my 깨사모 name and sex (if exactly one), without exposing the roster.
create or replace function my_roster_match() returns table (class_id text, kind text) language sql stable security definer set search_path = public as $$
  select r.class_id, r.kind from roster r join profiles p on p.id = auth.uid()
  where r.name = p.name and r.sex = p.sex
    and (select count(*) from roster r2 where r2.name = p.name and r2.sex = p.sex) = 1;
$$;
grant execute on function my_roster_match() to authenticated;

-- Approval: roster teachers and staff become teachers (staff keep no class).
create or replace function roster_role_on_approve() returns trigger language plpgsql security definer set search_path = public as $$
declare r roster;
begin
  if new.approved and not coalesce(old.approved, false) and new.role = 'student' then
    select * into r from roster where name = new.name and sex = new.sex and kind in ('teacher', 'staff') limit 1;
    if r.id is not null then
      new.role := 'teacher';
      new.class_id := r.class_id;
      new.title := r.title;
    end if;
  end if;
  return new;
end $$;
create trigger profiles_roster_role before update on profiles for each row execute function roster_role_on_approve();

-- 교제록 attendance by name, so students who have not joined the app yet can be checked too.
alter table posts add column if not exists gyoje_attendee_names text[];

-- Scores: a class's size is its roster size (or more, if extra members joined), so partial sign-up
-- doesn't inflate a class's participation ratio.
create or replace view class_scores with (security_invoker = true) as
with m as (select date_trunc('month', (now() at time zone 'Asia/Seoul'))::date as start),
members as (
  select p.id, p.class_id from profiles p where p.approved and p.role in ('student', 'officer') and p.class_id is not null
),
sizes as (
  select c.id as class_id,
    greatest((select count(*) from roster r where r.class_id = c.id and r.kind = 'student'),
             (select count(*) from members mb where mb.class_id = c.id)) as size
  from classes c
),
reads as (select r.user_id, count(*) as chapters, count(distinct r.day) as days from reading_logs r, m where r.day >= m.start group by r.user_id),
sh as (select s.user_id, count(*) as n from shares s, m where s.day >= m.start group by s.user_id),
st as (select s.user_id, sum(s.seconds) / 3600.0 as hours, count(*) filter (where s.seconds > 0) as days from study_days s, m where s.day >= m.start group by s.user_id)
select c.id as class_id, c.name,
  max(sz.size) as members,
  coalesce(sum(coalesce(reads.chapters, 0)) / nullif(max(sz.size), 0), 0) as avg_chapters,
  coalesce(sum(coalesce(sh.n, 0)) / nullif(max(sz.size), 0), 0) as avg_shares,
  coalesce(sum(coalesce(st.hours, 0)) / nullif(max(sz.size), 0), 0) as avg_study_hours,
  count(*) filter (where reads.days >= 4) as participating_read,
  count(*) filter (where st.days >= 4) as participating_study
from classes c
join sizes sz on sz.class_id = c.id
left join members mb on mb.class_id = c.id
left join reads on reads.user_id = mb.id
left join sh on sh.user_id = mb.id
left join st on st.user_id = mb.id
group by c.id, c.name;
revoke all on class_scores from anon;
