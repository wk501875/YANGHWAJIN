-- 알림 문구 다듬기 (내용과 계산은 그대로).
do $$
declare r record; d text;
begin
  for r in select p.oid, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('on_award', 'awards_heads_up', 'weekly_digest') loop
    d := pg_get_functiondef(r.oid);
    if r.proname = 'on_award' then
      d := replace(d, '''말씀 랭킹 1위 분반'' else ''공부 랭킹 1위 분반''', '''지난달 말씀 랭킹 1위'' else ''지난달 공부 랭킹 1위''');
      d := replace(d, ''' 축하해요!''', ''', 축하해요!''');
    elsif r.proname = 'awards_heads_up' then
      d := replace(d, '''말씀 랭킹 1위 '' || coalesce', '''말씀 랭킹 '' || coalesce');
      d := replace(d, ''' · 공부 랭킹 1위 '' || coalesce', ''' · 공부 랭킹 '' || coalesce');
      d := replace(d, '''내일 아침에 자동 발표돼요. 현재 ''', '''내일 오전 9시에 자동으로 발표돼요. 지금 1위는 ''');
    else
      d := replace(d, '관리자 홈에서 확인해요', '관리자 홈에서 확인해 주세요');
    end if;
    execute d;
  end loop;
end $$;
