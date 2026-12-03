-- 공지는 선생님(교사·주임)만 쓴다. 학생 임원은 임원 게시판과 교제록 작성만.
drop policy if exists "posts write notice" on posts;
create policy "posts write notice" on posts for insert with check (
  author = auth.uid() and kind = 'notice' and my_role() in ('teacher', 'admin')
);
