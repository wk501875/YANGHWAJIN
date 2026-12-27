-- 학생·임원이 자기 글을 고칠 때 바꿀 수 없는 칸을 지켜요.
-- 교제록 승인 상태는 선생님만 바꿀 수 있고, 작성자는 "수정 요청됨"을 고쳐서 다시 "승인 대기"로 보낼 수만 있어요.
create or replace function guard_post_update() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if is_staff() or auth.uid() is null then return new; end if;
  if new.gyoje_status is distinct from old.gyoje_status
     and not (old.gyoje_status = 'revise' and new.gyoje_status = 'pending') then
    raise exception '교제록 승인 상태는 선생님만 바꿀 수 있어요';
  end if;
  if new.hidden is distinct from old.hidden or new.kind is distinct from old.kind or new.author is distinct from old.author
     or new.jbch_post_uid is distinct from old.jbch_post_uid or new.gyoje_sheet_at is distinct from old.gyoje_sheet_at then
    raise exception '바꿀 수 없는 항목이에요';
  end if;
  return new;
end $$;
drop trigger if exists posts_guard_update on posts;
create trigger posts_guard_update before update on posts for each row execute function guard_post_update();
