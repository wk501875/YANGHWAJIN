-- 로그인하지 않은 사용자(anon)의 권한을 모두 회수한다.
-- 지금까지도 RLS 때문에 실제로 읽히는 행은 없었지만, 테이블·뷰 권한과 함수 실행 권한 자체를 없애 한 겹 더 막는다.
-- 앱은 로그인 전에 DB를 직접 쓰지 않는다 (로그인은 Edge Function이 service role로 처리).

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;

-- 함수는 기본으로 PUBLIC(=anon 포함)에 실행 권한이 있다. PUBLIC·anon에서 빼고, 원래 쓰던 authenticated·service_role에만 준다.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig from pg_proc p
    where p.pronamespace = 'public'::regnamespace and has_function_privilege('anon', p.oid, 'execute')
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated, service_role', f.sig);
  end loop;
end $$;

-- 앞으로 만드는 테이블·함수도 anon에게 자동으로 열리지 않게.
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from public, anon;
alter default privileges in schema public grant execute on functions to authenticated, service_role;
