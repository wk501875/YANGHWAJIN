-- 임원 당번표: one row per month. Officers and teachers read it; only teachers (and admins) write it.
create table if not exists officer_duties (
  month text primary key check (month ~ '^\d{4}-\d{2}$'),
  sunday jsonb not null default '[]',   -- [{ "role": "암송", "who": "..." }]
  mcheyne jsonb not null default '[]',  -- [{ "day": "월", "who": "..." }]
  updated_by uuid references profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table officer_duties enable row level security;
drop policy if exists "duties read" on officer_duties;
create policy "duties read" on officer_duties for select using (my_role() in ('officer', 'teacher', 'admin'));
drop policy if exists "duties staff" on officer_duties;
create policy "duties staff" on officer_duties for all using (is_staff()) with check (is_staff());
