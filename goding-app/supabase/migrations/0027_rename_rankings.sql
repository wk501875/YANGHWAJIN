-- 말씀왕·열공왕 → 말씀 랭킹·공부 랭킹: 알림 문구만 바꿔요 (계산은 그대로).
do $$
declare r record; d text;
begin
  for r in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('on_award', 'weekly_digest', 'finalize_awards', 'awards_heads_up') loop
    d := pg_get_functiondef(r.oid);
    d := replace(d, '말씀왕 분반 발표', '말씀 랭킹 1위 분반');
    d := replace(d, '열공왕 분반 발표', '공부 랭킹 1위 분반');
    d := replace(d, '''말씀왕 '' || coalesce', '''말씀 랭킹 1위 '' || coalesce');
    d := replace(d, ''' · 열공왕 '' || coalesce', ''' · 공부 랭킹 1위 '' || coalesce');
    d := replace(d, '말씀왕', '말씀 랭킹');
    d := replace(d, '열공왕', '공부 랭킹');
    execute d;
  end loop;
end $$;
