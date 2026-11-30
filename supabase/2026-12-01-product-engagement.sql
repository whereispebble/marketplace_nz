-- Aggregate counts follow the current locality/coordinates publication model.
-- Apply after the existing 2026-09 migrations. Safe to run more than once.
begin;

create table if not exists public.product_views (
  product_id uuid not null references public.products(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  first_viewed_at timestamptz not null default now(),
  primary key (product_id, user_id)
);
alter table public.product_views enable row level security;
revoke all on public.product_views from public, anon, authenticated;
-- Hosted projects can have either text or UUID favorite IDs. Compare them as
-- text so legacy values cannot fail a UUID cast, and index that comparison.
create index if not exists favorites_product_id_text_idx on public.favorites ((product_id::text));

create or replace function public.get_product_engagement(
  p_product_id uuid,
  p_record_view boolean default false
)
returns table(view_count bigint, favorite_count bigint)
language plpgsql security definer set search_path = ''
as $function$
declare listing_owner uuid;
begin
  select p.user_id into listing_owner from public.products p
  where p.id = p_product_id and (
    p.user_id = auth.uid() or (
      p.status in ('available', 'reserved', 'sold')
      and p.lat between -90 and 90 and p.lng between -180 and 180
    )
  );
  if listing_owner is null then return; end if;

  if p_record_view and auth.uid() is not null and auth.uid() <> listing_owner then
    insert into public.product_views(product_id, user_id)
    values (p_product_id, auth.uid()) on conflict do nothing;
  end if;
  return query select
    (select count(*) from public.product_views v where v.product_id = p_product_id),
    (select count(*) from public.favorites f where f.product_id::text = p_product_id::text);
end;
$function$;
revoke all on function public.get_product_engagement(uuid, boolean) from public, anon, authenticated;
grant execute on function public.get_product_engagement(uuid, boolean) to anon, authenticated;

-- A grid reads its counts in one request without recording views or exposing
-- the identities of viewers and people who saved a listing.
create or replace function public.get_product_engagement_batch(p_product_ids uuid[])
returns table(product_id uuid, view_count bigint, favorite_count bigint)
language sql stable security definer set search_path = ''
as $function$
  select p.id,
    (select count(*) from public.product_views v where v.product_id = p.id),
    (select count(*) from public.favorites f where f.product_id::text = p.id::text)
  from public.products p
  where p.id = any(p_product_ids) and (
    p.user_id = auth.uid() or (
      p.status in ('available', 'reserved', 'sold')
      and p.lat between -90 and 90 and p.lng between -180 and 180
    )
  );
$function$;
revoke all on function public.get_product_engagement_batch(uuid[]) from public, anon, authenticated;
grant execute on function public.get_product_engagement_batch(uuid[]) to anon, authenticated;

notify pgrst, 'reload schema';
commit;
