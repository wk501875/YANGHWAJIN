-- 일산교회 고등부 앱 — initial schema.
-- Every app user is a Supabase auth user created by the `login` function after a successful
-- 깨사모 login. Row level security decides what each role can read and write.

create type app_role as enum ('student', 'officer', 'teacher', 'admin');
create type board_kind as enum ('notice', 'gyoje', 'class', 'prayer');
create type gyoje_status as enum ('pending', 'approved', 'revise');
create type suggestion_status as enum ('new', 'review', 'building', 'done', 'declined');

-- ---------- people ----------
create table classes (
  id text primary key,                 -- 예: g1mA
  name text not null unique,           -- 예: 고1형제A (출석 시트 B열과 같은 이름)
  sex text not null check (sex in ('형제', '자매')),
  sort int not null default 0,
  year int not null default extract(year from now())
);

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  userid text not null unique,         -- 깨사모 아이디
  name text not null,
  sex text not null check (sex in ('형제', '자매')),
  church_id text,
  birth_md text,                       -- 'MM-DD' only
  avatar text,
  role app_role not null default 'student',
  class_id text references classes,
  title text,                          -- 직분 for teachers without a class (주임, 자매차장)
  approved boolean not null default false,
  approved_by uuid references profiles,
  created_at timestamptz not null default now()
);

-- 깨사모 login hash, kept only so an approved 교제록 can be posted under the officer's name.
-- Never readable from the client.
create table private_hashes (
  user_id uuid primary key references profiles on delete cascade,
  hash text not null,
  updated_at timestamptz not null default now()
);

create or replace function my_role() returns app_role language sql stable security definer set search_path = public as
  $$ select role from profiles where id = auth.uid() and approved $$;
create or replace function is_staff() returns boolean language sql stable security definer set search_path = public as
  $$ select coalesce(my_role() in ('teacher', 'admin'), false) $$;
create or replace function is_member() returns boolean language sql stable security definer set search_path = public as
  $$ select my_role() is not null $$;

-- ---------- 맥체인 / 공부 ----------
create table reading_logs (
  user_id uuid not null references profiles on delete cascade,
  day date not null,
  chapter_idx smallint not null check (chapter_idx between 0 and 3),
  created_at timestamptz not null default now(),
  primary key (user_id, day, chapter_idx)
);

create table shares (                  -- 카톡 공유, counted once a day
  user_id uuid not null references profiles on delete cascade,
  day date not null,
  primary key (user_id, day)
);

create table highlights (
  user_id uuid not null references profiles on delete cascade,
  verse_code text not null,            -- 책2+장3+절3
  color text not null check (color in ('yellow', 'mint', 'blue')),
  primary key (user_id, verse_code)
);

create table study_days (
  user_id uuid not null references profiles on delete cascade,
  day date not null,
  seconds int not null default 0 check (seconds between 0 and 43200),  -- 12시간 상한
  breaks int not null default 0,       -- 쉬는 시간 성경 버튼
  running_since timestamptz,           -- non-null while the timer runs ("지금 공부 중")
  primary key (user_id, day)
);

create table exam_periods (
  id bigserial primary key,
  user_id uuid not null references profiles on delete cascade,
  starts date not null,
  ends date not null check (ends >= starts)
);

-- ---------- 게시판 ----------
create table posts (
  id uuid primary key default gen_random_uuid(),
  kind board_kind not null,
  author uuid not null references profiles,
  title text,
  body text not null default '',
  photos text[] not null default '{}', -- storage paths
  created_at timestamptz not null default now(),
  -- 교제록
  gyoje_date date,
  gyoje_word text,
  gyoje_attendees uuid[],
  gyoje_prayers jsonb,                 -- [{name, user_id?, text}]
  gyoje_status gyoje_status,
  gyoje_note text,                     -- 수정 요청 메모
  jbch_post_uid bigint,                -- 깨사모 게시글 uid after posting
  -- 기도제목
  prayer_source text,
  prayer_for text,                     -- 교제록 기도부탁: the person prayed for (author is the officer)
  answered boolean not null default false,
  hidden boolean not null default false
);

create table comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references posts on delete cascade,
  author uuid not null references profiles,
  body text not null check (length(body) between 1 and 1000),
  created_at timestamptz not null default now(),
  hidden boolean not null default false
);

create table reactions (               -- 좋아요 · 아멘 · 기도할게요
  post_id uuid not null references posts on delete cascade,
  user_id uuid not null references profiles on delete cascade,
  primary key (post_id, user_id)
);

create table anon_prayers (            -- 익명 기도제목: only the author and staff see it
  id uuid primary key default gen_random_uuid(),
  author uuid not null references profiles,
  body text not null,
  reply text,
  replied_by uuid references profiles,
  created_at timestamptz not null default now()
);

create table reports (
  id bigserial primary key,
  reporter uuid not null references profiles,
  post_id uuid references posts on delete cascade,
  comment_id uuid references comments on delete cascade,
  created_at timestamptz not null default now()
);

-- ---------- 참여 ----------
create table suggestions (
  id uuid primary key default gen_random_uuid(),
  author uuid not null references profiles,
  title text not null,
  status suggestion_status not null default 'new',
  reason text,
  created_at timestamptz not null default now()
);
create table suggestion_likes (
  suggestion_id uuid not null references suggestions on delete cascade,
  user_id uuid not null references profiles on delete cascade,
  primary key (suggestion_id, user_id)
);

create table name_candidates (
  id uuid primary key default gen_random_uuid(),
  author uuid not null references profiles,
  name text not null,
  why text,
  finalist boolean not null default false,
  created_at timestamptz not null default now()
);
create table name_votes (
  user_id uuid primary key references profiles on delete cascade,  -- 1인 1표
  candidate_id uuid not null references name_candidates on delete cascade
);

create table awards (
  month date not null,                 -- first day of the month
  category text not null check (category in ('word', 'study')),
  class_id text not null references classes,
  score numeric not null,
  announced_by uuid references profiles,
  announced_at timestamptz,
  primary key (month, category)
);

-- ---------- 분반 점수 (이번 달) ----------
-- 말씀왕 = (1인 평균 읽은 장 + 1인 평균 공유) × 참여 비율(그 달 4일 이상 읽은 사람 / 인원)
-- 열공왕 = 1인 평균 공부 시간 × 참여 비율(그 달 4일 이상 공부한 사람 / 인원)
create or replace view class_scores as
with m as (select date_trunc('month', (now() at time zone 'Asia/Seoul'))::date as start),
members as (
  select p.id, p.class_id from profiles p where p.approved and p.role in ('student', 'officer') and p.class_id is not null
),
reads as (
  select r.user_id, count(*) as chapters, count(distinct r.day) as days
  from reading_logs r, m where r.day >= m.start group by r.user_id
),
sh as (select s.user_id, count(*) as n from shares s, m where s.day >= m.start group by s.user_id),
st as (
  select s.user_id, sum(s.seconds) / 3600.0 as hours, count(*) filter (where s.seconds > 0) as days
  from study_days s, m where s.day >= m.start group by s.user_id
)
select c.id as class_id, c.name,
  count(mb.id) as members,
  coalesce(avg(coalesce(reads.chapters, 0)), 0) as avg_chapters,
  coalesce(avg(coalesce(sh.n, 0)), 0) as avg_shares,
  coalesce(avg(coalesce(st.hours, 0)), 0) as avg_study_hours,
  count(*) filter (where reads.days >= 4) as participating_read,
  count(*) filter (where st.days >= 4) as participating_study
from classes c
left join members mb on mb.class_id = c.id
left join reads on reads.user_id = mb.id
left join sh on sh.user_id = mb.id
left join st on st.user_id = mb.id
group by c.id, c.name;

-- ---------- row level security ----------
alter table classes enable row level security;
alter table profiles enable row level security;
alter table private_hashes enable row level security;  -- no policies: service role only
alter table reading_logs enable row level security;
alter table shares enable row level security;
alter table highlights enable row level security;
alter table study_days enable row level security;
alter table exam_periods enable row level security;
alter table posts enable row level security;
alter table comments enable row level security;
alter table reactions enable row level security;
alter table anon_prayers enable row level security;
alter table reports enable row level security;
alter table suggestions enable row level security;
alter table suggestion_likes enable row level security;
alter table name_candidates enable row level security;
alter table name_votes enable row level security;
alter table awards enable row level security;

create policy "classes readable" on classes for select using (auth.uid() is not null);
create policy "classes staff" on classes for all using (is_staff()) with check (is_staff());

create policy "profiles: self or members" on profiles for select using (id = auth.uid() or is_member());
create policy "profiles: self picks class" on profiles for update using (id = auth.uid() and not approved)
  with check (id = auth.uid() and not approved and role = 'student');
create policy "profiles: staff manage" on profiles for update using (is_staff()) with check (is_staff());

-- Own activity: write your own rows; members read everyone's (rankings, 공부 중 목록).
create policy "reading own" on reading_logs for insert with check (user_id = auth.uid() and is_member());
create policy "reading read" on reading_logs for select using (is_member());
create policy "shares own" on shares for insert with check (user_id = auth.uid() and is_member());
create policy "shares read" on shares for select using (is_member());
create policy "highlights own" on highlights for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "study own write" on study_days for insert with check (user_id = auth.uid() and is_member());
create policy "study own update" on study_days for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "study read" on study_days for select using (is_member());
create policy "exams own" on exam_periods for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "exams read" on exam_periods for select using (is_member());

create policy "posts read" on posts for select using (is_member() and (not hidden or is_staff()) and (kind <> 'gyoje' or gyoje_status = 'approved' or author = auth.uid() or is_staff()));
create policy "posts write notice" on posts for insert with check (author = auth.uid() and kind = 'notice' and my_role() in ('officer', 'teacher', 'admin'));
create policy "posts write gyoje" on posts for insert with check (author = auth.uid() and kind = 'gyoje' and my_role() = 'officer' and gyoje_status = 'pending');
create policy "posts write class" on posts for insert with check (author = auth.uid() and kind = 'class' and is_staff());
create policy "posts write prayer" on posts for insert with check (author = auth.uid() and kind = 'prayer' and is_member());
create policy "posts edit own" on posts for update using (author = auth.uid() and coalesce(gyoje_status, 'pending') <> 'approved') with check (author = auth.uid());
create policy "posts staff" on posts for update using (is_staff()) with check (is_staff());

create policy "comments read" on comments for select using (is_member() and (not hidden or is_staff()));
create policy "comments write" on comments for insert with check (author = auth.uid() and is_member()
  and exists (select 1 from posts p where p.id = post_id and p.kind <> 'notice'));
create policy "comments staff" on comments for update using (is_staff()) with check (is_staff());

create policy "reactions read" on reactions for select using (is_member());
create policy "reactions own" on reactions for insert with check (user_id = auth.uid() and is_member());
create policy "reactions undo" on reactions for delete using (user_id = auth.uid());

create policy "anon author or staff" on anon_prayers for select using (author = auth.uid() or is_staff());
create policy "anon write" on anon_prayers for insert with check (author = auth.uid() and is_member());
create policy "anon reply" on anon_prayers for update using (is_staff()) with check (is_staff());

create policy "reports write" on reports for insert with check (reporter = auth.uid() and is_member());
create policy "reports staff" on reports for select using (is_staff());

create policy "suggestions read" on suggestions for select using (is_member());
create policy "suggestions write" on suggestions for insert with check (author = auth.uid() and is_member());
create policy "suggestions staff" on suggestions for update using (is_staff()) with check (is_staff());
create policy "suggestion likes read" on suggestion_likes for select using (is_member());
create policy "suggestion likes own" on suggestion_likes for insert with check (user_id = auth.uid() and is_member());
create policy "suggestion likes undo" on suggestion_likes for delete using (user_id = auth.uid());

create policy "names read" on name_candidates for select using (is_member());
create policy "names write" on name_candidates for insert with check (author = auth.uid() and is_member()
  and (select count(*) from name_candidates n where n.author = auth.uid()) < 2);
create policy "names staff" on name_candidates for update using (is_staff()) with check (is_staff());
create policy "votes read" on name_votes for select using (is_member());
create policy "votes own" on name_votes for all using (user_id = auth.uid()) with check (user_id = auth.uid() and is_member());

create policy "awards read" on awards for select using (is_member());
create policy "awards admin" on awards for all using (my_role() = 'admin') with check (my_role() = 'admin');

-- Role changes (역할 지정) are only for the 최고 관리자.
create or replace function guard_role_change() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role and coalesce(my_role(), 'student') <> 'admin' and auth.role() <> 'service_role' then
    raise exception '역할은 주임만 바꿀 수 있어요';
  end if;
  return new;
end $$;
create trigger profiles_role_guard before update on profiles for each row execute function guard_role_change();

-- 교제록 사진 bucket (members read, officers upload)
insert into storage.buckets (id, name, public) values ('photos', 'photos', false) on conflict do nothing;
create policy "photos read" on storage.objects for select using (bucket_id = 'photos' and is_member());
create policy "photos upload" on storage.objects for insert with check (bucket_id = 'photos' and my_role() in ('officer', 'teacher', 'admin'));

-- The score view reads through the caller's permissions (members only), never as its owner.
alter view class_scores set (security_invoker = true);
revoke all on class_scores from anon;
