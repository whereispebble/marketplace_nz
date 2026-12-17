begin;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- One pending delivery per recipient and conversation. Existing messages are
-- deliberately not backfilled: only inserts after this migration enqueue mail.
create table if not exists private.chat_email_notifications (
  chat_id uuid not null references public.chats(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  latest_message_id uuid references public.messages(id) on delete set null,
  pending_since timestamptz,
  notify_after timestamptz,
  last_sent_at timestamptz,
  delivery_id uuid,
  snapshot jsonb,
  lease_id uuid,
  lease_until timestamptz,
  attempts integer not null default 0,
  failed boolean not null default false,
  primary key (chat_id, recipient_id)
);
alter table private.chat_email_notifications enable row level security;
revoke all on private.chat_email_notifications from public, anon, authenticated, service_role;
create index if not exists chat_email_notifications_due_idx
  on private.chat_email_notifications(notify_after)
  where pending_since is not null and not failed;
create index if not exists messages_chat_unread_idx
  on public.messages(chat_id, sender_id) where read_at is null;

create or replace function private.queue_chat_email_notification()
returns trigger language plpgsql security definer set search_path = '' as $function$
declare receiver uuid;
begin
  if new.read_at is not null then return new; end if;
  select case when c.buyer_id = new.sender_id then c.seller_id
              when c.seller_id = new.sender_id then c.buyer_id end
    into receiver from public.chats c where c.id = new.chat_id;
  if receiver is null or receiver = new.sender_id then return new; end if;
  insert into private.chat_email_notifications as n
    (chat_id, recipient_id, latest_message_id, pending_since, notify_after)
  values (new.chat_id, receiver, new.id, now(), now() + interval '2 minutes')
  on conflict (chat_id, recipient_id) do update set
    latest_message_id = excluded.latest_message_id,
    pending_since = coalesce(n.pending_since, now()),
    notify_after = case when n.pending_since is null or n.failed then
      greatest(now() + interval '2 minutes', n.last_sent_at + interval '15 minutes')
      else n.notify_after end,
    snapshot = case when n.failed then null else n.snapshot end,
    delivery_id = case when n.failed then null else n.delivery_id end,
    attempts = case when n.failed then 0 else n.attempts end,
    failed = false;
  return new;
end;
$function$;
revoke all on function private.queue_chat_email_notification() from public, anon, authenticated, service_role;
drop trigger if exists queue_chat_email_notification on public.messages;
create trigger queue_chat_email_notification after insert on public.messages
for each row execute function private.queue_chat_email_notification();

create or replace function public.claim_chat_email_notifications(p_limit integer default 5)
returns table(notification_id uuid, lease_id uuid, recipient_email text, chat_id uuid,
  sender_name text, product_title text, unread_count integer)
language plpgsql security definer set search_path = '' as $function$
declare
  job private.chat_email_notifications%rowtype;
  recipient text;
  sender text;
  product text;
  unread integer;
  lease uuid;
  payload jsonb;
  delivery uuid;
begin
  for job in select n.* from private.chat_email_notifications n
    where n.pending_since is not null and n.notify_after <= now() and not n.failed
      and (n.lease_until is null or n.lease_until < now())
    order by n.notify_after, n.chat_id, n.recipient_id
    limit greatest(1, least(coalesce(p_limit, 5), 20)) for update skip locked
  loop
    select u.email into recipient from auth.users u
      join public.chats c on c.id = job.chat_id and u.id in (c.buyer_id, c.seller_id)
      where u.id = job.recipient_id and u.email_confirmed_at is not null
        and coalesce(u.email, '') <> '' and (u.banned_until is null or u.banned_until < now());
    select count(*)::integer into unread from public.messages m
      where m.chat_id = job.chat_id and m.sender_id <> job.recipient_id and m.read_at is null;
    if recipient is null or unread = 0 or job.latest_message_id is null then
      update private.chat_email_notifications n set pending_since = null, notify_after = null,
        delivery_id = null, snapshot = null, lease_id = null, lease_until = null, attempts = 0
        where n.chat_id = job.chat_id and n.recipient_id = job.recipient_id;
      continue;
    end if;
    payload := job.snapshot;
    delivery := job.delivery_id;
    if payload is null then
      select p.username into sender from public.messages m
        left join public.profiles p on p.id = m.sender_id where m.id = job.latest_message_id;
      select p.title into product from public.chats c
        left join public.products p on p.id = c.product_id where c.id = job.chat_id;
      payload := jsonb_build_object('recipient_email', recipient,
        'sender_name', coalesce(nullif(sender, ''), 'Someone'),
        'product_title', coalesce(nullif(product, ''), 'your conversation'),
        'unread_count', unread, 'through_message_id', job.latest_message_id);
      delivery := pg_catalog.gen_random_uuid();
    elsif payload->>'recipient_email' is distinct from recipient then
      -- A retry must never deliver to a previous address after an email change.
      payload := jsonb_set(payload, '{recipient_email}', to_jsonb(recipient));
      delivery := pg_catalog.gen_random_uuid();
    end if;
    lease := pg_catalog.gen_random_uuid();
    update private.chat_email_notifications n set delivery_id = delivery, snapshot = payload,
      lease_id = lease, lease_until = now() + interval '5 minutes', attempts = n.attempts + 1
      where n.chat_id = job.chat_id and n.recipient_id = job.recipient_id;
    return query select delivery, lease, payload->>'recipient_email', job.chat_id,
      payload->>'sender_name', payload->>'product_title', (payload->>'unread_count')::integer;
  end loop;
end;
$function$;
revoke all on function public.claim_chat_email_notifications(integer) from public, anon, authenticated;
grant execute on function public.claim_chat_email_notifications(integer) to service_role;

create or replace function public.finish_chat_email_notification(
  p_notification_id uuid, p_lease_id uuid, p_delivered boolean
)
returns boolean language plpgsql security definer set search_path = '' as $function$
declare job private.chat_email_notifications%rowtype;
begin
  select n.* into job from private.chat_email_notifications n
    where n.delivery_id = p_notification_id and n.lease_id = p_lease_id for update;
  if not found then return false; end if;
  if p_delivered is true then
    update private.chat_email_notifications n set
      last_sent_at = now(), snapshot = null, delivery_id = null, lease_id = null, lease_until = null,
      attempts = 0, failed = false,
      pending_since = case when n.latest_message_id::text = job.snapshot->>'through_message_id'
        then null else n.pending_since end,
      notify_after = case when n.latest_message_id::text = job.snapshot->>'through_message_id'
        then null else now() + interval '15 minutes' end
      where n.chat_id = job.chat_id and n.recipient_id = job.recipient_id;
  else
    update private.chat_email_notifications n set lease_id = null, lease_until = null,
      failed = n.attempts >= 8,
      notify_after = now() + make_interval(mins => power(2, least(n.attempts, 5))::integer)
      where n.chat_id = job.chat_id and n.recipient_id = job.recipient_id;
  end if;
  return true;
end;
$function$;
revoke all on function public.finish_chat_email_notification(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.finish_chat_email_notification(uuid, uuid, boolean) to service_role;

notify pgrst, 'reload schema';
commit;
