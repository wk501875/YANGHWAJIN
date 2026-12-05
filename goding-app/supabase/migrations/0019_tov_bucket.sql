-- 토브성경 자료 (장 소제목, 구절 단어, 설교 링크, 책 개요, 성경사전).
-- 토브성경은 로그인해야 보이는 자료라, 공개 사이트나 깃허브에 두지 않고 비공개 보관함에 둬요.
-- 앱에 로그인한 사람(is_member)만 읽을 수 있어요. 올리기: scripts/tov/upload.py (service key).
insert into storage.buckets (id, name, public) values ('tov', 'tov', false) on conflict do nothing;
drop policy if exists "tov read" on storage.objects;
create policy "tov read" on storage.objects for select using (bucket_id = 'tov' and is_member());
