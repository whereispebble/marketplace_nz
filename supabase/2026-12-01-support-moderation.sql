begin;

-- Re-use existing profile reports so they appear in the same staff queue.
-- Keep the listing reference if a listing is taken down during review.
alter table public.user_reports
  add column if not exists listing_id uuid,
  add column if not exists status text,
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewed_by uuid references auth.users(id) on delete set null,
  add column if not exists resolution_note text;

-- Some deployed databases use a boolean resolved flag instead of status.
-- Backfill only rows without a status so reruns preserve moderation decisions.
do $legacy_report_status$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'user_reports'
      and column_name = 'resolved' and data_type = 'boolean'
  ) then
    update public.user_reports
    set status = case when resolved then 'resolved' else 'open' end
    where status is null;
  else
    update public.user_reports set status = 'open' where status is null;
  end if;
end;
$legacy_report_status$;
alter table public.user_reports alter column status set default 'open';

alter table public.user_reports enable row level security;
revoke all on public.user_reports from public, anon, authenticated;
-- Older frontends may still submit profile reports through the table.
grant insert (reporter_id, reported_user_id, reason, details) on public.user_reports to authenticated;

create table if not exists public.moderation_members (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.moderation_members enable row level security;
revoke all on public.moderation_members from public, anon, authenticated;

create index if not exists user_reports_reporter_created_idx
  on public.user_reports (reporter_id, created_at desc);
create index if not exists user_reports_queue_status_idx
  on public.user_reports (status, created_at desc, id);

create or replace function public.validate_roadmarket_report()
returns trigger
language plpgsql security definer set search_path = ''
as $function$
declare caller uuid := auth.uid();
begin
  if caller is null or new.reporter_id is distinct from caller then
    raise exception 'Sign in to report' using errcode = '42501';
  end if;
  if new.reported_user_id::text = caller::text then
    raise exception 'You cannot report your own account' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.public_profiles p where p.id::text = new.reported_user_id::text
  ) then
    raise exception 'The profile is no longer available' using errcode = 'P0002';
  end if;
  if new.reason is null or new.reason not in (
    'Scam or fraud', 'Fake or misleading listing', 'Offensive or abusive behaviour', 'Spam', 'Other'
  ) then
    raise exception 'Invalid report reason' using errcode = '22023';
  end if;
  if char_length(new.details) > 2000 then
    raise exception 'Report details are too long' using errcode = '22023';
  end if;

  -- Serialise submissions by the same account so parallel retries cannot
  -- bypass duplicate detection or the hourly limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(caller::text, 0));
  if exists (
    select 1 from public.user_reports r
    where r.reporter_id = caller
      and r.reported_user_id = new.reported_user_id
      and r.listing_id is not distinct from new.listing_id
      and coalesce(r.status, 'open') in ('open', 'reviewing')
  ) then
    raise exception 'A report for this item is already open' using errcode = '23505';
  end if;
  if (
    select count(*) from public.user_reports r
    where r.reporter_id = caller and r.created_at > now() - interval '1 hour'
  ) >= 5 then
    raise exception 'Report rate limit reached' using errcode = 'P0001';
  end if;

  new.created_at := now();
  new.status := 'open';
  new.details := nullif(btrim(new.details), '');
  return new;
end;
$function$;
revoke all on function public.validate_roadmarket_report() from public, anon, authenticated;

drop trigger if exists validate_roadmarket_report on public.user_reports;
create trigger validate_roadmarket_report before insert on public.user_reports
for each row execute function public.validate_roadmarket_report();

create or replace function public.submit_roadmarket_report(
  p_target_type text, p_target_id uuid, p_reason text, p_details text default null
)
returns uuid
language plpgsql security definer set search_path = ''
as $function$
declare
  caller uuid := auth.uid();
  reported_user public.user_reports.reported_user_id%type;
  product_ref uuid;
  report_ref uuid;
begin
  if caller is null then
    raise exception 'Sign in to report' using errcode = '42501';
  end if;

  if p_target_type = 'listing' then
    select p.user_id into reported_user
    from public.products p
    where p.id = p_target_id and p.status in ('available', 'reserved', 'sold')
      and p.lat between -90 and 90 and p.lng between -180 and 180;
    if reported_user is null then
      raise exception 'The listing is no longer available' using errcode = 'P0002';
    end if;
    product_ref := p_target_id;
  elsif p_target_type = 'profile' then
    reported_user := p_target_id;
  else
    raise exception 'Invalid report target' using errcode = '22023';
  end if;
  if reported_user is null then
    raise exception 'Invalid report target' using errcode = '22023';
  end if;

  insert into public.user_reports (reporter_id, reported_user_id, listing_id, reason, details)
  values (caller, reported_user, product_ref, p_reason, p_details)
  returning id into report_ref;
  return report_ref;
end;
$function$;
revoke all on function public.submit_roadmarket_report(text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.submit_roadmarket_report(text, uuid, text, text) to authenticated;

create or replace function public.is_roadmarket_moderator()
returns boolean
language sql stable security definer set search_path = ''
as $function$
  select exists (select 1 from public.moderation_members m where m.user_id = auth.uid());
$function$;
revoke all on function public.is_roadmarket_moderator() from public, anon, authenticated;

-- NULL means no access. Staff see only a count in the header.
create or replace function public.moderation_alert_count()
returns integer
language sql stable security definer set search_path = ''
as $function$
  select case when public.is_roadmarket_moderator() then (
    select count(*)::integer from public.user_reports r where r.status = 'open' or r.status is null
  ) end;
$function$;
revoke all on function public.moderation_alert_count() from public, anon, authenticated;
grant execute on function public.moderation_alert_count() to authenticated;

create or replace function public.list_roadmarket_reports(
  p_closed boolean default false, p_offset integer default 0, p_case_id uuid default null
)
returns table(
  id uuid, reported_user_id text, listing_id uuid, reason text, details text,
  status text, created_at timestamptz, reviewed_at timestamptz, resolution_note text
)
language plpgsql stable security definer set search_path = ''
as $function$
begin
  if not public.is_roadmarket_moderator() then
    raise exception 'Moderator access required' using errcode = '42501';
  end if;

  return query
  select r.id, r.reported_user_id::text, r.listing_id, r.reason, r.details,
    case when r.status is null or r.status = 'open' then 'open'
         when r.status = 'reviewing' then 'reviewing' else 'resolved' end,
    r.created_at, r.reviewed_at, r.resolution_note
  from public.user_reports r
  where (p_case_id is not null and r.id = p_case_id)
    or (p_case_id is null and (coalesce(r.status, 'open') not in ('open', 'reviewing')) = p_closed)
  order by case when r.reason = 'Scam or fraud' then 0 else 1 end,
    r.created_at desc nulls last, r.id desc
  limit 26 offset greatest(p_offset, 0);
end;
$function$;
revoke all on function public.list_roadmarket_reports(boolean, integer, uuid) from public, anon, authenticated;
grant execute on function public.list_roadmarket_reports(boolean, integer, uuid) to authenticated;

create or replace function public.review_roadmarket_report(
  p_report_id uuid, p_expected_status text, p_status text, p_note text default null
)
returns boolean
language plpgsql security definer set search_path = ''
as $function$
declare note text := nullif(btrim(p_note), '');
begin
  if not public.is_roadmarket_moderator() then
    raise exception 'Moderator access required' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('reviewing', 'resolved')
    or p_expected_status is null or p_expected_status not in ('open', 'reviewing')
    or p_status = p_expected_status
    or char_length(note) > 1000
    or (p_status = 'resolved' and note is null) then
    raise exception 'Invalid review or missing resolution note' using errcode = '22023';
  end if;

  update public.user_reports r
  set status = p_status, reviewed_by = auth.uid(), reviewed_at = now(),
      resolution_note = case when p_status = 'resolved' then note else null end
  where r.id = p_report_id and coalesce(r.status, 'open') = p_expected_status;
  return found;
end;
$function$;
revoke all on function public.review_roadmarket_report(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.review_roadmarket_report(uuid, text, text, text) to authenticated;

notify pgrst, 'reload schema';
commit;
