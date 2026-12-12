begin;

create table public.worklog_bug_reports (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  category text not null check (category in ('auth', 'work', 'cash', 'install', 'other')),
  title varchar(80) not null check (title ~ '[^[:space:]]'),
  details varchar(2000) not null check (details ~ '[^[:space:]]'),
  contact_email varchar(254) check (contact_email ~ '^[^[:space:]@]+@[^[:space:]@]+$')
);

create index worklog_bug_reports_created on public.worklog_bug_reports (created_at desc);
alter table public.worklog_bug_reports enable row level security;
revoke all on public.worklog_bug_reports from public, anon, authenticated;

create function public.worklog_submit_bug_report(
  p_category text, p_title text, p_details text, p_contact_email text default null
) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  receipt uuid;
begin
  -- Serialize the burst check and insert without tracking visitors or IP addresses.
  perform pg_advisory_xact_lock(hashtextextended('public.worklog_submit_bug_report', 0));
  if (select count(*) from public.worklog_bug_reports
      where created_at > now() - interval '1 minute') >= 20 then
    raise sqlstate 'PT429' using message = 'Too many reports. Try again in one minute.';
  end if;

  insert into public.worklog_bug_reports (category, title, details, contact_email)
    values (p_category, btrim(p_title), btrim(p_details), nullif(btrim(p_contact_email), ''))
    returning id into receipt;
  return receipt;
end;
$$;

revoke all on function public.worklog_submit_bug_report(text, text, text, text) from public, anon, authenticated;
grant execute on function public.worklog_submit_bug_report(text, text, text, text) to anon, authenticated;
notify pgrst, 'reload schema';
commit;
