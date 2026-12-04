-- 0018: 연속 불참 알림. 일요일 21:10 KST에 attendance 함수가 출석부를 읽어,
-- 토요교제나 주일을 2번 연속 빠진 학생이 있는 반의 담임 선생님께 학생 수만 알림으로 보낸다 (이름은 관리자 홈에서만).
-- 같은 날 두 번 불려도 job_runs('absence', 날짜)로 한 번만 보낸다.
select cron.unschedule('absence-alert') where exists (select 1 from cron.job where jobname = 'absence-alert');
select cron.schedule('absence-alert', '10 12 * * 0', $cron$
  select net.http_post(
    url := replace((select value from app_secrets where key = 'sync_url'), 'board-sync', 'attendance'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', (select value from app_secrets where key = 'push_secret')),
    body := '{"action":"absence"}'::jsonb,
    timeout_milliseconds := 30000)
  where exists (select 1 from app_secrets where key = 'sync_url');
$cron$);
