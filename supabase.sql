begin;

create table public.worklog_shifts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  entry_date date not null check (entry_date between date '1900-01-01' and date '9999-12-31'),
  label varchar(80) not null check (btrim(label) <> ''),
  hours numeric not null check (hours > 0 and hours <= 24 and mod(hours, 0.25) = 0),
  wage integer not null check (wage between 0 and 99999999),
  note varchar(300) not null default ''
);

create table public.worklog_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  entry_date date not null check (entry_date between date '1900-01-01' and date '9999-12-31'),
  label varchar(80) not null check (btrim(label) <> ''),
  kind text not null check (kind in ('income', 'expense')),
  amount integer not null check (amount between 1 and 99999999),
  note varchar(300) not null default ''
);

create index worklog_shifts_month on public.worklog_shifts (user_id, entry_date desc, id);
create index worklog_transactions_month on public.worklog_transactions (user_id, entry_date desc, id);

alter table public.worklog_shifts enable row level security;
alter table public.worklog_transactions enable row level security;

revoke all on public.worklog_shifts, public.worklog_transactions from public, anon, authenticated;
grant select, insert, update, delete on public.worklog_shifts, public.worklog_transactions to authenticated;

create policy own_shifts on public.worklog_shifts for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy own_transactions on public.worklog_transactions for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

commit;
