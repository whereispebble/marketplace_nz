begin;
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

create or replace function private.dispatch_chat_email_notifications()
returns void language plpgsql security definer set search_path = '' as $function$
declare secret text;
begin
  select decrypted_secret into secret from vault.decrypted_secrets
    where name = 'roadmarket_message_email_secret' limit 1;
  if secret is null or length(secret) < 32 then return; end if;
  if not exists (
    select 1 from private.chat_email_notifications n
    where n.pending_since is not null and n.notify_after <= now() and not n.failed
      and (n.lease_until is null or n.lease_until < now())
  ) then return; end if;
  perform net.http_post(
    url := 'https://www.roadmarket.co.nz/api/message-notifications',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || secret),
    body := '{}'::jsonb, timeout_milliseconds := 30000
  );
end;
$function$;
revoke all on function private.dispatch_chat_email_notifications() from public, anon, authenticated, service_role;

select cron.schedule('roadmarket-message-emails', '* * * * *', 'select private.dispatch_chat_email_notifications();');
commit;
