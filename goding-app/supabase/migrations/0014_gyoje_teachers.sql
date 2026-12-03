-- 교제록은 학생 임원뿐 아니라 선생님(교사·주임)도 쓸 수 있다. 승인 흐름은 같다(대기 → 선생님 승인 → 깨사모 게시).
drop policy if exists "posts write gyoje" on posts;
create policy "posts write gyoje" on posts for insert with check (
  author = auth.uid() and kind = 'gyoje' and my_role() in ('officer', 'teacher', 'admin') and gyoje_status = 'pending'
);
