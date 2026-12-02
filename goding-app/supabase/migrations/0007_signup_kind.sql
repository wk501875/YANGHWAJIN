-- 0007: 선생님이 가입할 때 "선생님"으로 들어오게 한다.
-- Before, everyone had to pick a class and showed up as a student until approved ("학생이 가입을 기다려요"),
-- and teachers without a class (부장·교역자) could not send a request at all.

alter table profiles add column if not exists signup_kind text check (signup_kind in ('student', 'teacher'));

-- The "waiting for approval" notice says 선생님 for teachers and staff (claimed or on the roster).
create or replace function on_profile_change() returns trigger language plpgsql security definer set search_path = public as $$
declare who text;
begin
  if new.approved and not coalesce(old.approved, false) then
    perform notify(array[new.id], 'approved', '가입이 승인됐어요', '이제 고등부 앱을 모두 쓸 수 있어요.', '/');
  elsif not new.approved and (
      (new.class_id is not null and old.class_id is distinct from new.class_id)
      or (new.signup_kind is not null and old.signup_kind is distinct from new.signup_kind)) then
    who := case when new.signup_kind = 'teacher'
                  or exists (select 1 from roster r where r.name = new.name and r.sex = new.sex and r.kind in ('teacher', 'staff'))
                then ' 선생님이 가입을 기다려요.' else ' 학생이 가입을 기다려요.' end;
    perform notify(staff_ids(), 'signup', '가입 승인 요청', new.name || who, '/more/admin');
  end if;
  return new;
end $$;
