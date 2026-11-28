-- 0004: 2027년 고등부 분반과 담당 선생님.
-- teacher_name shows the 담당 until that teacher signs up and is given the teacher role for the class.
alter table classes add column if not exists teacher_name text;

-- The temporary classes from setup are replaced (no member has been placed in them yet).
update profiles set class_id = null where class_id in (select id from classes) and class_id not in
  ('m1', 'm2', 'm3-1', 'm3-2', 'f1-1', 'f1-2', 'f2-1', 'f2-2', 'f3');
delete from classes where id not in ('m1', 'm2', 'm3-1', 'm3-2', 'f1-1', 'f1-2', 'f2-1', 'f2-2', 'f3');

insert into classes (id, name, sex, sort, year, teacher_name) values
  ('m1',   '고등형제 1학년', '형제', 1, 2027, '이준원'),
  ('m2',   '고등형제 2학년', '형제', 2, 2027, '정준영'),
  ('m3-1', '고등형제 3-1반', '형제', 3, 2027, '윤지훈'),
  ('m3-2', '고등형제 3-2반', '형제', 4, 2027, '류정완'),
  ('f1-1', '고등자매 1-1반', '자매', 5, 2027, '강규빈'),
  ('f1-2', '고등자매 1-2반', '자매', 6, 2027, '이수아'),
  ('f2-1', '고등자매 2-1반', '자매', 7, 2027, '유호연'),
  ('f2-2', '고등자매 2-2반', '자매', 8, 2027, '양하영'),
  ('f3',   '고등자매 3학년', '자매', 9, 2027, '최은선')
on conflict (id) do update set name = excluded.name, sex = excluded.sex, sort = excluded.sort, year = excluded.year, teacher_name = excluded.teacher_name;
