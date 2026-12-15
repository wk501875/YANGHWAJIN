-- 0025: 학생 임원 당번표. 교사가 매달 새로 입력하고, 임원·교사만 볼 수 있다.
-- data = { "sunday": [{"role": "반주", "names": ["임하경S"]}], "mac": [{"day": "월", "names": ["이민재B"]}] }
create table if not exists duty_boards (
  month text primary key check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table duty_boards enable row level security;
drop policy if exists "duty read" on duty_boards;
drop policy if exists "duty staff" on duty_boards;
create policy "duty read" on duty_boards for select using (coalesce(my_role() in ('officer', 'teacher', 'admin'), false));
create policy "duty staff" on duty_boards for all using (is_staff()) with check (is_staff());

-- 당번 하루 전 저녁(21:00 KST)에 그 당번인 학생에게 알림을 보낸다.
-- 내일이 주일이면 주일 역할, 월~토면 그날 맥체인 당번. 이름 뒤의 B/S/T는 떼고 앱 가입 이름과 맞춘다.
-- 같은 날 두 번 불려도 job_runs('duty', 날짜)로 한 번만 보낸다.
create or replace function duty_remind(dry boolean default false)
returns table (user_id uuid, title text, body text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  today date := (now() at time zone 'Asia/Seoul')::date;
  tmr date := (now() at time zone 'Asia/Seoul')::date + 1;
  dow int := extract(dow from ((now() at time zone 'Asia/Seoul')::date + 1))::int;
  days text[] := array['일', '월', '화', '수', '목', '금', '토'];
  d jsonb;
  r record;
begin
  if not dry then
    insert into job_runs (kind, day) values ('duty', today) on conflict do nothing;
    if not found then return; end if;
  end if;
  select b.data into d from duty_boards b where b.month = to_char(tmr, 'YYYY-MM');
  if d is null then return; end if;
  for r in
    with items as (
      select e->>'role' as what, n.nm
        from jsonb_array_elements(coalesce(d->'sunday', '[]'::jsonb)) e,
             jsonb_array_elements_text(coalesce(e->'names', '[]'::jsonb)) n(nm)
       where dow = 0
      union all
      select '맥체인 당번', n.nm
        from jsonb_array_elements(coalesce(d->'mac', '[]'::jsonb)) e,
             jsonb_array_elements_text(coalesce(e->'names', '[]'::jsonb)) n(nm)
       where dow > 0 and e->>'day' = days[dow + 1]
    )
    select p.id as uid,
           '내일 당번이에요'::text as t,
           ('내일 ' || case when dow = 0 then '주일' else days[dow + 1] || '요일' end || ' · ' || string_agg(i.what, ', '))::text as b
      from items i
      join profiles p on p.approved and p.role in ('student', 'officer')
                     and p.name = regexp_replace(trim(i.nm), '[BbSsTt]$', '')
     group by p.id
  loop
    user_id := r.uid; title := r.t; body := r.b;
    if not dry then
      insert into notifications (user_id, kind, title, body, link) values (r.uid, 'duty', r.t, r.b, '/more/officer');
    end if;
    return next;
  end loop;
end $$;
revoke all on function duty_remind(boolean) from public, anon, authenticated;

select cron.unschedule('duty-remind') where exists (select 1 from cron.job where jobname = 'duty-remind');
select cron.schedule('duty-remind', '0 12 * * *', $$select duty_remind()$$);   -- 21:00 KST
