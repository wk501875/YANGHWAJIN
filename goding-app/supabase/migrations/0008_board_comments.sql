-- 0008: 교제록 댓글 ↔ 깨사모 중고등부 게시판 댓글
-- App comments on a 교제록 that reached 깨사모 are posted there under the commenter's own name, and comments written
-- on 깨사모 are copied into the app. jbch_uid ties the two copies together. People who aren't app members keep
-- their 깨사모 name (ext_name) and have no profile.

alter table comments alter column author drop not null;
alter table comments add column if not exists jbch_uid bigint unique;
alter table comments add column if not exists ext_userid text;
alter table comments add column if not exists ext_name text;
alter table comments add column if not exists jbch_state text check (jbch_state in ('pending', 'ok', 'failed'));
alter table comments drop constraint if exists comments_who;
alter table comments add constraint comments_who check (author is not null or ext_name is not null);
alter table posts add column if not exists jbch_synced_at timestamptz;

-- A comment from someone outside the app still tells the post's author.
create or replace function on_comment_insert() returns trigger language plpgsql security definer set search_path = public as $$
declare a uuid; k board_kind;
begin
  select author, kind into a, k from posts where id = new.post_id;
  if a is not null and (new.author is null or a <> new.author) then
    perform notify(array[a], 'comment', '내 글에 댓글이 달렸어요', left(new.body, 60), '/board?tab=' || k::text);
  end if;
  return new;
end $$;

-- Every 5 minutes the database asks board-sync to copy new 깨사모 comments (and retry pushes that failed).
-- The shared secret never leaves the database.
insert into app_secrets (key, value)
  select 'sync_url', replace(value, '/functions/v1/push-send', '/functions/v1/board-sync') from app_secrets where key = 'push_url'
  on conflict (key) do update set value = excluded.value;

select cron.schedule('board-sync', '*/5 * * * *', $$
  select net.http_post(
    url := (select value from app_secrets where key = 'sync_url'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', (select value from app_secrets where key = 'push_secret')),
    body := '{"action":"pull"}'::jsonb)
  where exists (select 1 from posts where kind = 'gyoje' and jbch_post_uid is not null and created_at > now() - interval '30 days')
$$);
