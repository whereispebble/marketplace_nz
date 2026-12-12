-- Apply after support-moderation, once the Vercel endpoint and Vault secrets
-- are configured. The worker is inert until both secrets exist.
begin;

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

alter table public.user_reports
  add column if not exists alert_request_id bigint,
  add column if not exists alert_requested_at timestamptz,
  add column if not exists alert_delivered_at timestamptz;

create or replace function public.dispatch_roadmarket_moderation_alerts()
returns void
language plpgsql security definer set search_path = ''
as $function$
declare
  alert_url text;
  alert_secret text;
  refs uuid[];
  request_ref bigint;
begin
  if not pg_catalog.pg_try_advisory_xact_lock(
    pg_catalog.hashtextextended('roadmarket-moderation-alerts', 0)
  ) then return; end if;

  select decrypted_secret into alert_url
  from vault.decrypted_secrets where name = 'roadmarket_moderation_alert_url';
  select decrypted_secret into alert_secret
  from vault.decrypted_secrets where name = 'roadmarket_moderation_alert_secret';
  if alert_url is null or alert_url !~ '^https://[^/]+/api/moderation-alerts$'
    or alert_secret is null or char_length(alert_secret) < 32 then return; end if;

  update public.user_reports r set alert_delivered_at = now()
  from net._http_response response
  where r.alert_delivered_at is null and r.alert_request_id = response.id
    and response.status_code between 200 and 299;

  select array_agg(pending.id) into refs
  from (
    select r.id from public.user_reports r
    where (r.status = 'open' or r.status is null) and r.alert_delivered_at is null
      and (r.alert_requested_at is null or r.alert_requested_at < now() - interval '30 minutes')
    order by case when r.reason = 'Scam or fraud' then 0 else 1 end, r.created_at nulls last, r.id
    limit 20
  ) pending;
  if refs is null then return; end if;

  select net.http_post(
    url := alert_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || alert_secret),
    body := jsonb_build_object('caseIds', refs),
    timeout_milliseconds := 30000
  ) into request_ref;

  update public.user_reports
  set alert_request_id = request_ref, alert_requested_at = now()
  where id = any(refs);
end;
$function$;
revoke all on function public.dispatch_roadmarket_moderation_alerts() from public, anon, authenticated;

select cron.schedule(
  'roadmarket-moderation-alerts', '*/5 * * * *',
  'select public.dispatch_roadmarket_moderation_alerts();'
);

commit;
