-- 0006: 읽기 리마인드, 주간 요약, 월간 시상 자동 발표, 공지 읽음 확인
-- Scheduled jobs (pg_cron, UTC) call the functions below. Every job is logged in job_runs so a second
-- fire on the same day does nothing, and every job has a dry-run mode that changes nothing.

create extension if not exists pg_cron;

create table if not exists job_runs (
  kind text not null,
  day date not null,
  ran_at timestamptz not null default now(),
  primary key (kind, day)
);
alter table job_runs enable row level security;   -- no policies: server only

-- ---------- 분반 점수를 달 단위로 계산 (뷰는 이 함수를 이번 달로 부른다) ----------
create or replace function class_scores_for(m date)
returns table (class_id text, name text, members bigint, avg_chapters numeric, avg_shares numeric, avg_study_hours numeric,
               participating_read bigint, participating_study bigint)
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
st as (select s.user_id, sum(s.seconds) / 3600.0 as hours, count(*) filter (where s.seconds > 0) as days from study_days s, rng where s.day >= rng.start and s.day < rng.stop group by s.user_id)
select c.id, c.name,
  max(sz.size),
  coalesce(sum(coalesce(reads.chapters, 0)) / nullif(max(sz.size), 0), 0),
  coalesce(sum(coalesce(sh.n, 0)) / nullif(max(sz.size), 0), 0),
  coalesce(sum(coalesce(st.hours, 0)) / nullif(max(sz.size), 0), 0),
  count(*) filter (where reads.days >= 4),
  count(*) filter (where st.days >= 4)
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

-- Ranking with the same rules as the app (src/lib/scoring.ts): averages rounded to 1 decimal, ties go to the higher
-- participation ratio. rk = 1 for the winner; tie = true when the top two are still level after both rules.
create or replace function class_ranking(m date, cat text)
returns table (class_id text, score numeric, part numeric, rk int, tie boolean)
language sql stable as $$
  with s as (
    select c.class_id,
      case cat when 'word' then (round(c.avg_chapters, 1) + round(c.avg_shares, 1)) * c.participating_read::numeric / c.members
               else round(c.avg_study_hours, 1) * c.participating_study::numeric / c.members end as score,
      (case cat when 'word' then c.participating_read else c.participating_study end)::numeric / c.members as part
    from class_scores_for(m) c where c.members > 0
  ), r as (
    select s.*, row_number() over (order by s.score desc, s.part desc, s.class_id) as rk from s
  )
  select r.class_id, r.score, r.part, r.rk::int,
    exists (select 1 from r r2 where r2.rk = 2 and r2.score = r.score and r2.part = r.part) and r.rk = 1
  from r;
$$;

-- ---------- 2. 읽기 리마인드 (매일 21:00 KST) ----------
create or replace function remind_unread(dry boolean default false)
returns table (user_id uuid, chapters_left int)
language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Seoul')::date;
begin
  if not dry then
    insert into job_runs (kind, day) values ('remind', today) on conflict do nothing;
    if not found then return; end if;
  end if;
  return query
    select p.id, (4 - coalesce(rd.n, 0))::int
    from profiles p
    left join lateral (select count(*) as n from reading_logs r where r.user_id = p.id and r.day = today) rd on true
    where p.approved and p.role in ('student', 'officer') and coalesce(rd.n, 0) < 4
      and not exists (select 1 from exam_periods e where e.user_id = p.id and today between e.starts and e.ends)
      and not exists (select 1 from notifications n where n.user_id = p.id and n.kind = 'nudge' and (n.created_at at time zone 'Asia/Seoul')::date = today);
  if not dry then
    perform notify(array(select t.user_id from remind_unread(true) t), 'remind', '오늘 맥체인이 남았어요', '잠들기 전에 말씀 한 장만 읽어 볼까요?', '/bible');
  end if;
end $$;

-- ---------- 3. 주간 요약 (일요일 20:00 KST) ----------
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
    with rk as (select x.class_id, x.rk from class_ranking(date_trunc('month', today)::date, 'word') x),
    mine as (
      select p.id, p.class_id,
        (select count(*) from reading_logs r where r.user_id = p.id and r.day between ws and we) as ch,
        (select coalesce(sum(s.seconds), 0) from study_days s where s.user_id = p.id and s.day between ws and we) as sec
      from profiles p where p.approved and p.role in ('student', 'officer')
    )
    select m.id, '이번 주 요약'::text,
      case when m.ch = 0 and m.sec = 0 then '이번 주는 기록이 없어요. 새 주도 한 장부터 다시 시작해 봐요'
           else '말씀 ' || m.ch || '장 읽고 ' || round(m.sec / 3600.0, 1) || '시간 공부했어요'
                || coalesce(' · 우리 반 말씀왕 ' || rk.rk || '위', '') end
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

-- Teachers see who in the admin page (names stay off lock screens).
create or replace function inactive_this_week() returns table (user_id uuid, class_id text)
language sql stable security definer set search_path = public as $$
  select p.id, p.class_id from profiles p
  where is_staff() and p.approved and p.role in ('student', 'officer') and p.class_id is not null
    and not exists (select 1 from reading_logs r where r.user_id = p.id
                    and r.day >= date_trunc('week', (now() at time zone 'Asia/Seoul'))::date);
$$;
grant execute on function inactive_this_week() to authenticated;

-- ---------- 4. 월간 시상 자동 발표 ----------
-- Every day 09:05 KST the job checks whether it is the 1st; if so, last month's winners are announced.
-- A winner already announced by hand is kept (on conflict do nothing). A true tie is left for the head teacher.
create or replace function finalize_awards(dry boolean default false)
returns table (cat text, class_id text, score numeric, note text)
language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Seoul')::date; m date; c text; w record; n int := 0;
begin
  if extract(day from today) <> 1 then return; end if;
  m := (date_trunc('month', today) - interval '1 month')::date;
  if not dry then
    insert into job_runs (kind, day) values ('awards', today) on conflict do nothing;
    if not found then return; end if;
  end if;
  foreach c in array array['word', 'study'] loop
    select * into w from class_ranking(m, c) where rk = 1;
    if w.class_id is null or w.score <= 0 then
      cat := c; class_id := null; score := null; note := '기록이 없어 발표하지 않음'; return next; continue;
    end if;
    if w.tie then
      cat := c; class_id := w.class_id; score := w.score; note := '동점이라 발표하지 않음';
      if not dry then perform notify(staff_ids(), 'award', '시상 동점', (case c when 'word' then '말씀왕' else '열공왕' end) || ' 1위가 동점이에요. 관리자 홈에서 정해 주세요', '/more/admin'); end if;
      return next; continue;
    end if;
    cat := c; class_id := w.class_id; score := w.score; note := '발표';
    if not dry then
      insert into awards (month, category, class_id, score, announced_at) values (m, c, w.class_id, w.score, now()) on conflict (month, category) do nothing;
    end if;
    return next;
  end loop;
end $$;

-- The evening before, tell teachers who is leading so they can step in.
create or replace function awards_heads_up(dry boolean default false)
returns table (body text)
language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Seoul')::date; m date := date_trunc('month', today)::date; msg text;
begin
  if (today + 1) <> (date_trunc('month', today) + interval '1 month')::date then return; end if;
  if not dry then
    insert into job_runs (kind, day) values ('awards-heads-up', today) on conflict do nothing;
    if not found then return; end if;
  end if;
  select '말씀왕 ' || coalesce((select cl.name from class_ranking(m, 'word') r join classes cl on cl.id = r.class_id where r.rk = 1 and r.score > 0), '없음')
      || ' · 열공왕 ' || coalesce((select cl.name from class_ranking(m, 'study') r join classes cl on cl.id = r.class_id where r.rk = 1 and r.score > 0), '없음')
    into msg;
  body := '내일 아침에 자동 발표돼요. 현재 ' || msg; return next;
  if not dry then perform notify(staff_ids(), 'award', '내일 이달의 시상이 발표돼요', body, '/more/admin'); end if;
end $$;

-- ---------- 10. 공지 읽음 확인 ----------
create table if not exists notice_reads (
  post_id uuid not null references posts on delete cascade,
  user_id uuid not null references profiles on delete cascade default auth.uid(),
  read_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
alter table notice_reads enable row level security;
drop policy if exists "notice_reads insert own" on notice_reads;
create policy "notice_reads insert own" on notice_reads for insert with check (user_id = auth.uid());
drop policy if exists "notice_reads read own or staff" on notice_reads;
create policy "notice_reads read own or staff" on notice_reads for select using (user_id = auth.uid() or is_staff());

create table if not exists notice_nudges (post_id uuid not null references posts on delete cascade, day date not null, primary key (post_id, day));
alter table notice_nudges enable row level security;

-- Teachers: per notice, how many of the joined students have read it.
create or replace function notice_read_summary() returns table (post_id uuid, reads bigint, total bigint)
language sql stable security definer set search_path = public as $$
  with mem as (select id from profiles where approved and role in ('student', 'officer'))
  select po.id, (select count(*) from notice_reads nr where nr.post_id = po.id and nr.user_id in (select id from mem)),
         (select count(*) from mem)
  from posts po where is_staff() and po.kind = 'notice' and not po.hidden;
$$;
grant execute on function notice_read_summary() to authenticated;

create or replace function notice_readers(p_post uuid) returns table (user_id uuid, class_id text, read boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.class_id, exists (select 1 from notice_reads nr where nr.post_id = p_post and nr.user_id = p.id)
  from profiles p where is_staff() and p.approved and p.role in ('student', 'officer');
$$;
grant execute on function notice_readers(uuid) to authenticated;

-- Teachers: remind the ones who haven't read it. Once a day per notice.
create or replace function nudge_notice(p_post uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Seoul')::date; ttl text; ids uuid[];
begin
  if not is_staff() then raise exception '선생님만 보낼 수 있어요'; end if;
  select coalesce(title, left(body, 40)) into ttl from posts where id = p_post and kind = 'notice';
  if ttl is null then raise exception '공지를 찾을 수 없어요'; end if;
  insert into notice_nudges (post_id, day) values (p_post, today) on conflict do nothing;
  if not found then raise exception '오늘은 이미 다시 알렸어요. 내일 다시 보낼 수 있어요'; end if;
  select coalesce(array_agg(p.id), '{}') into ids from profiles p
    where p.approved and p.role in ('student', 'officer')
      and not exists (select 1 from notice_reads nr where nr.post_id = p_post and nr.user_id = p.id);
  perform notify(ids, 'notice', '아직 못 본 공지가 있어요', ttl, '/board?tab=notice');
  return coalesce(array_length(ids, 1), 0);
end $$;
grant execute on function nudge_notice(uuid) to authenticated;

-- ---------- 스케줄 (UTC) ----------
revoke all on function remind_unread(boolean), weekly_digest(boolean), finalize_awards(boolean), awards_heads_up(boolean) from public, anon, authenticated;
select cron.schedule('remind-unread', '0 12 * * *', $$select remind_unread()$$);        -- 21:00 KST
select cron.schedule('weekly-digest', '0 11 * * 0', $$select weekly_digest()$$);        -- 일요일 20:00 KST
select cron.schedule('awards-heads-up', '5 12 * * *', $$select awards_heads_up()$$);     -- 21:05 KST, only on the last day of the month
select cron.schedule('finalize-awards', '5 0 * * *', $$select finalize_awards()$$);      -- 09:05 KST, only on the 1st
