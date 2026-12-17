-- E-Shop stock deduction on order insert
-- Run once AFTER supabase/security-v2.sql and supabase/stock-restore.sql.
-- Safe to run again.
--
-- Stock used to be lowered by the browser calling public.decrement_stock()
-- after checkout. That function was SECURITY DEFINER and executable by anon,
-- so anyone with the public key could reduce any product's stock without an
-- order. Stock is now deducted inside the database when the order row is
-- inserted, and the public RPC is removed.

create or replace function public.decrement_stock_on_order()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_products jsonb;
  v_items    jsonb;
  v_item     jsonb;
  v_idx      int;
  v_stock    int;
  v_qty      int;
  v_new      int;
  v_changed  boolean := false;
begin
  v_items := new.data -> 'items';
  if v_items is null or jsonb_typeof(v_items) <> 'array' then
    return new;
  end if;

  select value into v_products from public.store where key = 'products';
  if v_products is null or jsonb_typeof(v_products) <> 'array' then
    return new;
  end if;

  for v_item in select * from jsonb_array_elements(v_items)
  loop
    select (t.ordinality - 1) into v_idx
    from jsonb_array_elements(v_products) with ordinality as t(elem, ordinality)
    where t.elem ->> 'id' = v_item ->> 'id'
    limit 1;

    if v_idx is null then
      continue;
    end if;

    -- Products without a numeric stock field are made-to-order; leave them be.
    if jsonb_typeof(v_products -> v_idx -> 'stock') is distinct from 'number' then
      v_idx := null;
      continue;
    end if;

    v_stock := coalesce((v_products -> v_idx ->> 'stock')::int, 0);
    v_qty := greatest(coalesce((v_item ->> 'quantity')::int, 1), 1);
    v_new := greatest(v_stock - v_qty, 0);

    v_products := jsonb_set(v_products, array[v_idx::text, 'stock'], to_jsonb(v_new), false);
    v_changed := true;
    v_idx := null;
  end loop;

  if v_changed then
    update public.store
    set value = v_products, updated_at = now()
    where key = 'products';
  end if;

  return new;
end;
$$;

-- Old client-side RPC: remove it first so an in-flight old browser cannot
-- double-decrement stock once the insert trigger is active.
drop function if exists public.decrement_stock(jsonb);

-- Trigger functions do not need a public EXECUTE grant; triggers still fire.
revoke all on function public.decrement_stock_on_order() from public, anon, authenticated;

drop trigger if exists orders_decrement_stock on public.orders;
create trigger orders_decrement_stock
after insert on public.orders
for each row execute function public.decrement_stock_on_order();
