-- 앱 이름 투표 현황은 선생님(교사·관리자)만: 학생·임원은 자기 표만 읽어요.
drop policy if exists "votes read" on name_votes;
create policy "votes read" on name_votes for select using (user_id = auth.uid() or is_staff());
