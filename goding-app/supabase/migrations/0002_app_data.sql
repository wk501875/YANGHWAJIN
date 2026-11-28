-- 0002: what the app needs to run on real data.

-- "지금 공부 중": a running timer counts only while the app keeps reporting in.
alter table study_days add column if not exists last_seen timestamptz;

-- Edit and delete your own words; staff can tidy anything.
create policy "posts delete own or staff" on posts for delete
  using ((author = auth.uid() and coalesce(gyoje_status, 'pending') <> 'approved') or is_staff());
create policy "comments edit own" on comments for update using (author = auth.uid()) with check (author = auth.uid());
create policy "comments delete own or staff" on comments for delete using (author = auth.uid() or is_staff());
create policy "names delete own" on name_candidates for delete using (author = auth.uid() and not finalist);
create policy "suggestions delete own" on suggestions for delete using ((author = auth.uid() and status = 'new') or is_staff());
create policy "anon delete own" on anon_prayers for delete using (author = auth.uid() and reply is null);

-- Staff may reject a sign-up (clears the chosen class so the student can pick again).
-- (covered by "profiles: staff manage")

-- 이번 주 공부 (월요일 시작, 서울 시간): per person, members only (caller's permissions).
create or replace view weekly_study with (security_invoker = true) as
with w as (select date_trunc('week', (now() at time zone 'Asia/Seoul'))::date as start)
select p.id as user_id, p.name, p.class_id, p.role, p.title,
  coalesce(sum(s.seconds), 0) / 3600.0 as hours
from profiles p
join study_days s on s.user_id = p.id
cross join w
where s.day >= w.start and p.approved and p.role in ('student', 'officer')
group by p.id, p.name, p.class_id, p.role, p.title;
revoke all on weekly_study from anon;

-- 오늘 읽기: how many of today's 4 chapters each member has read (for 분반 오늘 현황).
create or replace view today_reading with (security_invoker = true) as
select p.id as user_id, p.class_id, count(r.chapter_idx) as chapters
from profiles p
left join reading_logs r on r.user_id = p.id and r.day = (now() at time zone 'Asia/Seoul')::date
where p.approved and p.role in ('student', 'officer') and p.class_id is not null
group by p.id, p.class_id;
revoke all on today_reading from anon;

-- Members can see who else is in the app (names, class, role) but approval queue only for staff:
-- unapproved profiles are readable by staff via the existing "profiles: self or members" policy.
