begin;

alter table public.products add column if not exists original_price numeric;

create or replace function public.capture_product_original_price()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if old.original_price is not null then
      new.original_price := old.original_price;
      return new;
    end if;

    -- Existing listings use the last stored public price as their baseline.
    if old.status in ('available', 'reserved', 'sold')
       and old.price > 0 and old.price < 'Infinity'::numeric then
      new.original_price := old.price;
      return new;
    end if;
  end if;

  new.original_price := null;
  if new.status in ('available', 'reserved', 'sold')
     and new.price > 0 and new.price < 'Infinity'::numeric then
    new.original_price := new.price;
  end if;
  return new;
end;
$$;

create or replace trigger products_capture_original_price
before insert or update of price, status, original_price on public.products
for each row execute function public.capture_product_original_price();

revoke all on function public.capture_product_original_price() from public, anon, authenticated;

notify pgrst, 'reload schema';

commit;
