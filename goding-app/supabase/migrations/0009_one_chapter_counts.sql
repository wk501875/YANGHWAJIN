-- 하루 1장만 읽어도 읽은 것으로 친다 (이전: 4장). 알림 대상도 "오늘 한 장도 안 읽은 사람"으로 바꾼다.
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
    where p.approved and p.role in ('student', 'officer') and coalesce(rd.n, 0) < 1
      and not exists (select 1 from exam_periods e where e.user_id = p.id and today between e.starts and e.ends)
      and not exists (select 1 from notifications n where n.user_id = p.id and n.kind = 'nudge' and (n.created_at at time zone 'Asia/Seoul')::date = today);
  if not dry then
    perform notify(array(select t.user_id from remind_unread(true) t), 'remind', '오늘 맥체인 아직이에요', '잠들기 전에 말씀 한 장만 읽어도 점수에 들어가요.', '/bible');
  end if;
end $$;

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
      and (select count(*) from reading_logs r where r.user_id = p.id and r.day = today) < 1
  )
  select count(*) into n from targets;
  perform notify(array(select p.id from profiles p
    where p.approved and p.class_id = me.class_id and p.id <> me.id and p.role in ('student', 'officer')
      and (select count(*) from reading_logs r where r.user_id = p.id and r.day = today) < 1),
    'nudge', '분반 친구가 기다려요', '오늘 맥체인을 같이 읽어요! 한 장도 좋아요.', '/bible');
  return n;
end $$;
grant execute on function nudge_class() to authenticated;
