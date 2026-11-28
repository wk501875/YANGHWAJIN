-- 0003: 고등부 달력 일정, 알림함, 푸시 구독, "분반에 알리기"

-- ---------- 달력 (선생님이 등록) ----------
create table events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 1 and 80),
  starts date not null,
  ends date check (ends is null or ends >= starts),
  created_by uuid references profiles,
  created_at timestamptz not null default now()
);
alter table events enable row level security;
create policy "events read" on events for select using (is_member());
create policy "events staff" on events for all using (is_staff()) with check (is_staff());

-- ---------- 알림함 ----------
create table notifications (
  id bigserial primary key,
  user_id uuid not null references profiles on delete cascade,
  kind text not null,
  title text not null,
  body text,
  link text,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index notifications_user_recent on notifications (user_id, created_at desc);
alter table notifications enable row level security;
create policy "notifications own read" on notifications for select using (user_id = auth.uid());
create policy "notifications own mark" on notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "notifications own delete" on notifications for delete using (user_id = auth.uid());

create table push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references profiles on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
alter table push_subscriptions enable row level security;
create policy "push own" on push_subscriptions for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Public settings the app may read (the VAPID public key).
create table app_config (key text primary key, value text not null);
alter table app_config enable row level security;
create policy "config read" on app_config for select using (auth.uid() is not null);

-- Server-only secrets (no policies: unreadable from the app).
create table app_secrets (key text primary key, value text not null);
alter table app_secrets enable row level security;

-- ---------- sending ----------
create extension if not exists pg_net;

create or replace function notify(uids uuid[], p_kind text, p_title text, p_body text default null, p_link text default null)
returns void language sql security definer set search_path = public as $$
  insert into notifications (user_id, kind, title, body, link)
  select u, p_kind, p_title, p_body, p_link from unnest(uids) as u where u is not null;
$$;
revoke all on function notify(uuid[], text, text, text, text) from public, anon, authenticated;

create or replace function staff_ids() returns uuid[] language sql stable security definer set search_path = public as
  $$ select coalesce(array_agg(id), '{}') from profiles where approved and role in ('teacher', 'admin') $$;
create or replace function member_ids() returns uuid[] language sql stable security definer set search_path = public as
  $$ select coalesce(array_agg(id), '{}') from profiles where approved $$;

-- Every new notification is pushed to the person's phones by the push-send function.
create or replace function push_new_notification() returns trigger language plpgsql security definer set search_path = public as $$
declare url text; secret text;
begin
  select value into url from app_secrets where key = 'push_url';
  select value into secret from app_secrets where key = 'push_secret';
  if url is not null and secret is not null and exists (select 1 from push_subscriptions where user_id = new.user_id) then
    perform net.http_post(url := url, headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', secret),
      body := jsonb_build_object('user_id', new.user_id, 'title', new.title, 'body', new.body, 'link', new.link));
  end if;
  return new;
end $$;
create trigger notifications_push after insert on notifications for each row execute function push_new_notification();

-- ---------- what triggers a notification ----------
create or replace function on_profile_change() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.approved and not coalesce(old.approved, false) then
    perform notify(array[new.id], 'approved', '가입이 승인됐어요', '이제 고등부 앱을 모두 쓸 수 있어요.', '/');
  elsif not new.approved and new.class_id is not null and (old.class_id is distinct from new.class_id) then
    perform notify(staff_ids(), 'signup', '가입 승인 요청', new.name || ' 학생이 가입을 기다려요.', '/more/admin');
  end if;
  return new;
end $$;
create trigger profiles_notify after update on profiles for each row execute function on_profile_change();

create or replace function on_post_insert() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'notice' then
    perform notify(array(select x from unnest(member_ids()) x where x <> new.author), 'notice', '새 공지', coalesce(new.title, left(new.body, 40)), '/board?tab=notice');
  elsif new.kind = 'gyoje' and new.gyoje_status = 'pending' then
    perform notify(staff_ids(), 'gyoje', '교제록 승인 요청', coalesce(new.title, '토요교제록'), '/more/admin');
  end if;
  return new;
end $$;
create trigger posts_notify_insert after insert on posts for each row execute function on_post_insert();

create or replace function on_post_update() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'gyoje' and new.gyoje_status is distinct from old.gyoje_status then
    if new.gyoje_status = 'approved' then
      perform notify(array[new.author], 'gyoje', '교제록이 승인됐어요', coalesce(new.title, '토요교제록'), '/board?tab=gyoje');
    elsif new.gyoje_status = 'revise' then
      perform notify(array[new.author], 'gyoje', '교제록 수정 요청', coalesce(nullif(new.gyoje_note, ''), '선생님이 수정을 요청했어요.'), '/board?tab=gyoje');
    elsif new.gyoje_status = 'pending' then
      perform notify(staff_ids(), 'gyoje', '교제록 승인 요청', coalesce(new.title, '토요교제록'), '/more/admin');
    end if;
  end if;
  return new;
end $$;
create trigger posts_notify_update after update on posts for each row execute function on_post_update();

create or replace function on_comment_insert() returns trigger language plpgsql security definer set search_path = public as $$
declare a uuid; k board_kind;
begin
  select author, kind into a, k from posts where id = new.post_id;
  if a is not null and a <> new.author then
    perform notify(array[a], 'comment', '내 글에 댓글이 달렸어요', left(new.body, 60), '/board?tab=' || k::text);
  end if;
  return new;
end $$;
create trigger comments_notify after insert on comments for each row execute function on_comment_insert();

create or replace function on_anon_reply() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.reply is not null and old.reply is null then
    perform notify(array[new.author], 'anon', '선생님이 답장했어요', left(new.reply, 60), '/board?tab=prayer');
  end if;
  return new;
end $$;
create trigger anon_notify after update on anon_prayers for each row execute function on_anon_reply();

create or replace function on_award() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.announced_at is not null and (tg_op = 'INSERT' or old.announced_at is null) then
    perform notify(member_ids(), 'award', case new.category when 'word' then '말씀왕 분반 발표' else '열공왕 분반 발표' end,
      (select name from classes where id = new.class_id) || ' 축하해요!', '/');
  end if;
  return new;
end $$;
create trigger awards_notify after insert or update on awards for each row execute function on_award();

-- ---------- 분반에 알리기: once a day per student, to classmates who haven't finished today ----------
create table nudges (sender uuid not null references profiles on delete cascade, day date not null, primary key (sender, day));
alter table nudges enable row level security;

create or replace function nudge_class() returns integer language plpgsql security definer set search_path = public as $$
declare me profiles; n integer; today date := (now() at time zone 'Asia/Seoul')::date;
begin
  select * into me from profiles where id = auth.uid() and approved;
  if me.id is null or me.class_id is null then raise exception '분반이 있는 회원만 보낼 수 있어요'; end if;
  insert into nudges (sender, day) values (me.id, today) on conflict do nothing;
  if not found then raise exception '오늘은 이미 알렸어요. 내일 다시 보낼 수 있어요'; end if;
  with targets as (
    select p.id from profiles p
    where p.approved and p.class_id = me.class_id and p.id <> me.id and p.role in ('student', 'officer')
      and (select count(*) from reading_logs r where r.user_id = p.id and r.day = today) < 4
  )
  select count(*) into n from targets;
  perform notify(array(select p.id from profiles p
    where p.approved and p.class_id = me.class_id and p.id <> me.id and p.role in ('student', 'officer')
      and (select count(*) from reading_logs r where r.user_id = p.id and r.day = today) < 4),
    'nudge', '분반 친구가 기다려요', '오늘 맥체인을 같이 읽어요!', '/bible');
  return n;
end $$;
grant execute on function nudge_class() to authenticated;
