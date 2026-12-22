-- One limit for all listings, including drafts. Existing covers and URLs stay intact.
alter table public.products drop constraint if exists products_photo_limit;
alter table public.products add constraint products_photo_limit check (
  images is null or (jsonb_typeof(images) = 'array' and jsonb_array_length(images) <= 20)
);

-- Older installations also enforce a five-photo cap in the publication check
-- and the image projection trigger. Keep their other validations when present.
do $migration$
begin
  if exists (select 1 from pg_constraint where conrelid = 'public.products'::regclass
             and conname = 'products_published_complete') then
    alter table public.products drop constraint products_published_complete;
    alter table public.products add constraint products_published_complete check (
      status in ('draft','paused') or (
        price is not null and price > 0 and lat is not null and lng is not null and
        coalesce(length(btrim(make)),0)>0 and coalesce(length(btrim(model)),0)>0 and
        coalesce(length(btrim(location)),0)>0 and images is not null and jsonb_array_length(images) >= 1
      )
    ) not valid;
  end if;

  if to_regprocedure('public.sync_product_images()') is not null then
    create or replace function public.sync_product_images()
    returns trigger language plpgsql security definer set search_path = '' as $$
    begin
      if new.images is null or jsonb_typeof(new.images) <> 'array' then raise exception 'Invalid images'; end if;
      if exists (select 1 from jsonb_array_elements(new.images) value where jsonb_typeof(value) <> 'string' or (value #>> '{}') !~ '^https://') then
        raise exception 'Invalid image URL';
      end if;
      if new.image is distinct from (new.images ->> 0) then raise exception 'Cover must match first image'; end if;
      delete from public.product_images where product_id = new.id;
      insert into public.product_images(product_id, image_url, sort_order)
        select new.id, value, (ordinality - 1)::integer from jsonb_array_elements_text(new.images) with ordinality;
      return new;
    end $$;
  end if;
end $migration$;
