-- E-Shop returns & exchanges
-- Run once in Supabase: Dashboard -> SQL Editor -> New query -> paste -> Run.
-- Safe to run again (everything is idempotent). Run AFTER:
--   supabase/security-v2.sql
--   supabase/stock-on-order.sql
--   supabase/stock-restore.sql
--
-- What it does
-- ------------
-- 1. `request_return(id, phone, payload)` — a customer (signed in or guest with
--    the checkout phone) asks to return or exchange items of a Delivered order
--    within 7 days of delivery. The record is appended to orders.data.returns.
-- 2. `cancel_return(id, phone, return_id)` — the customer cancels their own
--    request while it is still `Requested`.
-- 3. `sync_stock_on_return` trigger — when an admin marks a received item as
--    passed inspection, only the returned quantities are added back to product
--    stock (once). Reverting the inspection takes them out again.
-- 4. Storage policy so customers can upload return photos to media/returns/.

-- ------------------------------------------------------------ 1. request_return --
create or replace function public.request_return(p_id bigint, p_phone text, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_data jsonb;
  v_returns jsonb;
  v_items jsonb;
  v_new_returns jsonb := '[]'::jsonb;
  v_clean_items jsonb := '[]'::jsonb;
  v_photos jsonb := '[]'::jsonb;
  v_used jsonb := '{}'::jsonb;
  v_requested jsonb := '{}'::jsonb;
  v_ret jsonb;
  v_line jsonb;
  v_line2 jsonb;
  v_req_item jsonb;
  v_order_item jsonb;
  v_snapshot jsonb;
  v_photo jsonb;
  v_delivered_at timestamptz;
  v_stamp text;
  v_type text;
  v_reason text;
  v_note text;
  v_exchange_note text;
  v_return_id text;
  v_idx int;
  v_qty int;
  v_ordered_qty int;
  v_prev_qty int;
  v_key text;
  v_fault boolean;
  v_delivery_refunded boolean := false;
  v_has_delivery_refund boolean := false;
begin
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    return jsonb_build_object('ok', false, 'code', 'bad_request');
  end if;

  select * into v_order
  from public.orders o
  where o.id = p_id
    and length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) >= 10
    and right(regexp_replace(coalesce(o.phone, ''), '\D', '', 'g'), 10)
      = right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10)
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  if v_order.status <> 'Delivered' then
    return jsonb_build_object('ok', false, 'code', 'not_delivered');
  end if;

  v_data := coalesce(v_order.data, '{}'::jsonb);

  -- Delivery time = last Delivered entry in statusHistory, else row updated_at.
  select (h ->> 'date')::timestamptz into v_delivered_at
  from jsonb_array_elements(coalesce(v_data -> 'statusHistory', '[]'::jsonb)) h
  where h ->> 'status' = 'Delivered'
    and (h ->> 'date') ~ '^\d{4}-\d{2}-\d{2}'
  order by (h ->> 'date')::timestamptz desc
  limit 1;

  if v_delivered_at is null then
    v_delivered_at := v_order.updated_at;
  end if;

  if v_delivered_at is not null and now() > v_delivered_at + interval '7 days' then
    return jsonb_build_object('ok', false, 'code', 'window_expired');
  end if;

  v_type := lower(coalesce(p_payload ->> 'type', 'return'));
  if v_type not in ('return', 'exchange') then
    return jsonb_build_object('ok', false, 'code', 'bad_request');
  end if;

  v_reason := coalesce(p_payload ->> 'reason', '');
  if v_reason not in ('damaged', 'wrong', 'change_of_mind', 'other') then
    return jsonb_build_object('ok', false, 'code', 'bad_request');
  end if;

  v_note := left(btrim(coalesce(p_payload ->> 'note', '')), 1000);
  v_exchange_note := left(btrim(coalesce(p_payload ->> 'exchangeNote', '')), 500);
  if v_type = 'exchange' and v_exchange_note = '' then
    return jsonb_build_object('ok', false, 'code', 'exchange_note_required');
  end if;

  v_returns := coalesce(v_data -> 'returns', '[]'::jsonb);
  if jsonb_typeof(v_returns) <> 'array' then
    v_returns := '[]'::jsonb;
  end if;

  -- How many pieces of each order item are already claimed by live requests.
  for v_ret in select * from jsonb_array_elements(v_returns) loop
    if coalesce(v_ret ->> 'status', '') not in ('Rejected', 'Cancelled') then
      for v_line in select * from jsonb_array_elements(coalesce(v_ret -> 'items', '[]'::jsonb)) loop
        v_key := coalesce(v_line ->> 'index', '');
        if v_key <> '' then
          v_used := jsonb_set(
            v_used,
            array[v_key],
            to_jsonb(coalesce((v_used ->> v_key)::int, 0) + greatest(coalesce((v_line ->> 'quantity')::int, 1), 1)),
            true
          );
        end if;
      end loop;
    end if;
  end loop;

  v_items := coalesce(v_data -> 'items', '[]'::jsonb);
  if jsonb_typeof(v_items) <> 'array' then
    v_items := '[]'::jsonb;
  end if;

  if p_payload -> 'items' is null
     or jsonb_typeof(p_payload -> 'items') <> 'array'
     or jsonb_array_length(p_payload -> 'items') = 0 then
    return jsonb_build_object('ok', false, 'code', 'invalid_items');
  end if;

  for v_req_item in select * from jsonb_array_elements(p_payload -> 'items') loop
    v_idx := null;
    v_qty := null;
    begin
      v_idx := (v_req_item ->> 'index')::int;
      v_qty := (v_req_item ->> 'quantity')::int;
    exception when others then
      return jsonb_build_object('ok', false, 'code', 'invalid_items');
    end;

    if v_idx is null or v_qty is null or v_qty < 1
       or v_idx < 0 or v_idx >= jsonb_array_length(v_items) then
      return jsonb_build_object('ok', false, 'code', 'invalid_items');
    end if;

    v_order_item := v_items -> v_idx;
    v_ordered_qty := greatest(coalesce((v_order_item ->> 'quantity')::int, 1), 1);
    v_key := v_idx::text;
    v_prev_qty := coalesce((v_requested ->> v_key)::int, 0);

    if coalesce((v_used ->> v_key)::int, 0) + v_prev_qty + v_qty > v_ordered_qty then
      return jsonb_build_object('ok', false, 'code', 'invalid_items');
    end if;

    v_requested := jsonb_set(v_requested, array[v_key], to_jsonb(v_prev_qty + v_qty), true);
  end loop;

  if v_requested = '{}'::jsonb then
    return jsonb_build_object('ok', false, 'code', 'invalid_items');
  end if;

  -- Snapshot the selected items in catalog order so the record is self-contained.
  for v_idx in 0 .. (jsonb_array_length(v_items) - 1) loop
    v_key := v_idx::text;
    if v_requested ? v_key then
      v_order_item := v_items -> v_idx;
      v_snapshot := jsonb_build_object(
        'index', v_idx,
        'id', to_jsonb(coalesce(nullif(v_order_item ->> 'id', ''), nullif(v_order_item ->> 'productId', ''), '')),
        'name', v_order_item -> 'name',
        'name_bn', v_order_item -> 'name_bn',
        'price', coalesce(v_order_item -> 'price', '0'::jsonb),
        'quantity', (v_requested ->> v_key)::int,
        'unit', v_order_item -> 'unit',
        'size', v_order_item -> 'size',
        'color', v_order_item -> 'color',
        'cartKey', v_order_item -> 'cartKey'
      );
      v_clean_items := v_clean_items || jsonb_build_array(v_snapshot);
    end if;
  end loop;

  -- At most 3 photos (URLs or compressed data URLs, validated as strings).
  if p_payload ? 'photos' and jsonb_typeof(p_payload -> 'photos') = 'array' then
    for v_photo in select * from jsonb_array_elements(p_payload -> 'photos') loop
      if jsonb_typeof(v_photo) = 'string'
         and length(v_photo #>> '{}') > 0
         and jsonb_array_length(v_photos) < 3 then
        v_photos := v_photos || jsonb_build_array(v_photo);
      end if;
    end loop;
  end if;

  -- Delivery charge is refunded for our faults, and only on the first such return.
  v_fault := v_reason in ('damaged', 'wrong');
  if v_fault and v_type = 'return' then
    for v_ret in select * from jsonb_array_elements(v_returns) loop
      if coalesce(v_ret ->> 'status', '') not in ('Rejected', 'Cancelled')
         and coalesce(v_ret ->> 'type', 'return') = 'return'
         and coalesce((v_ret ->> 'deliveryRefunded')::boolean, false) = true then
        v_has_delivery_refund := true;
      end if;
    end loop;
    v_delivery_refunded := not v_has_delivery_refund;
  end if;

  v_stamp := to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_return_id := 'R' || to_char(now() at time zone 'UTC', 'YYMMDDHH24MISS')
    || lpad((floor(random() * 1000))::int::text, 3, '0');

  v_ret := jsonb_build_object(
    'id', v_return_id,
    'type', v_type,
    'status', 'Requested',
    'items', v_clean_items,
    'reason', v_reason,
    'note', v_note,
    'exchangeNote', v_exchange_note,
    'photos', v_photos,
    'deliveryRefunded', v_delivery_refunded,
    'requestedAt', v_stamp,
    'updatedAt', v_stamp,
    'history', jsonb_build_array(
      jsonb_build_object(
        'status', 'Requested',
        'date', v_stamp,
        'note', case when v_type = 'exchange' then 'Exchange requested' else 'Return requested' end
      )
    )
  );

  v_new_returns := v_returns || jsonb_build_array(v_ret);

  update public.orders
     set data = jsonb_set(v_data, '{returns}', v_new_returns, true),
         updated_at = now()
   where id = p_id;

  return jsonb_build_object('ok', true, 'returnId', v_return_id, 'return', v_ret);
end;
$$;

grant execute on function public.request_return(bigint, text, jsonb) to anon, authenticated;

-- ------------------------------------------------------------ 2. cancel_return --
create or replace function public.cancel_return(p_id bigint, p_phone text, p_return_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_data jsonb;
  v_returns jsonb;
  v_new_returns jsonb := '[]'::jsonb;
  v_ret jsonb;
  v_stamp text;
  v_updated boolean := false;
begin
  select * into v_order
  from public.orders o
  where o.id = p_id
    and length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) >= 10
    and right(regexp_replace(coalesce(o.phone, ''), '\D', '', 'g'), 10)
      = right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10)
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  v_data := coalesce(v_order.data, '{}'::jsonb);
  v_returns := coalesce(v_data -> 'returns', '[]'::jsonb);
  if jsonb_typeof(v_returns) <> 'array' then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  v_stamp := to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');

  for v_ret in select * from jsonb_array_elements(v_returns) loop
    if not v_updated and coalesce(v_ret ->> 'id', '') = coalesce(p_return_id, '') then
      if coalesce(v_ret ->> 'status', '') <> 'Requested' then
        return jsonb_build_object('ok', false, 'code', 'locked');
      end if;
      v_ret := jsonb_set(v_ret, '{status}', to_jsonb('Cancelled'::text), true);
      v_ret := jsonb_set(v_ret, '{updatedAt}', to_jsonb(v_stamp), true);
      v_ret := jsonb_set(
        v_ret,
        '{history}',
        coalesce(v_ret -> 'history', '[]'::jsonb) || jsonb_build_array(
          jsonb_build_object('status', 'Cancelled', 'date', v_stamp, 'note', 'Cancelled by customer')
        ),
        true
      );
      v_updated := true;
    end if;
    v_new_returns := v_new_returns || jsonb_build_array(v_ret);
  end loop;

  if not v_updated then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;

  update public.orders
     set data = jsonb_set(v_data, '{returns}', v_new_returns, true),
         updated_at = now()
   where id = p_id;

  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.cancel_return(bigint, text, text) to anon, authenticated;

-- ------------------------------------------------- 3. restock on passed inspection --
create or replace function public.sync_stock_on_return()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old_returns jsonb;
  v_new_returns jsonb;
  v_old_ret jsonb;
  v_new_ret jsonb;
  v_item jsonb;
  v_products jsonb;
  v_idx int;
  v_stock int;
  v_qty int;
  v_delta int;
  v_new_passed boolean;
  v_old_passed boolean;
  v_changed boolean := false;
begin
  if tg_op <> 'UPDATE' then
    return new;
  end if;

  v_old_returns := coalesce(old.data -> 'returns', '[]'::jsonb);
  v_new_returns := coalesce(new.data -> 'returns', '[]'::jsonb);
  if jsonb_typeof(v_old_returns) <> 'array' then
    v_old_returns := '[]'::jsonb;
  end if;
  if jsonb_typeof(v_new_returns) <> 'array' then
    v_new_returns := '[]'::jsonb;
  end if;
  if v_old_returns = v_new_returns then
    return new;
  end if;

  select value into v_products from public.store where key = 'products';
  if v_products is null or jsonb_typeof(v_products) <> 'array' then
    return new;
  end if;

  for v_new_ret in select * from jsonb_array_elements(v_new_returns) loop
    v_old_ret := null;
    select elem into v_old_ret
    from jsonb_array_elements(v_old_returns) as old_ret(elem)
    where elem ->> 'id' = v_new_ret ->> 'id'
    limit 1;

    -- Restock only when inspection flips to passed, and undo if it is reverted.
    v_new_passed := coalesce(v_new_ret ->> 'inspection', '') = 'passed';
    v_old_passed := coalesce(v_old_ret ->> 'inspection', '') = 'passed';
    if v_new_passed = v_old_passed then
      continue;
    end if;

    v_delta := case when v_new_passed then 1 else -1 end;

    for v_item in select * from jsonb_array_elements(coalesce(v_new_ret -> 'items', '[]'::jsonb)) loop
      select (t.ordinality - 1) into v_idx
      from jsonb_array_elements(v_products) with ordinality as t(elem, ordinality)
      where t.elem ->> 'id' = v_item ->> 'id'
      limit 1;

      if v_idx is null then
        continue;
      end if;

      -- Made-to-order products have no numeric stock: leave them untouched.
      if jsonb_typeof(v_products -> v_idx -> 'stock') is distinct from 'number' then
        continue;
      end if;

      v_stock := coalesce((v_products -> v_idx ->> 'stock')::int, 0);
      v_qty := greatest(coalesce((v_item ->> 'quantity')::int, 1), 1);
      if v_delta > 0 then
        v_stock := v_stock + v_qty;
      else
        v_stock := greatest(v_stock - v_qty, 0);
      end if;

      v_products := jsonb_set(v_products, array[v_idx::text, 'stock'], to_jsonb(v_stock), false);
      v_changed := true;
      v_idx := null;
    end loop;
  end loop;

  if v_changed then
    update public.store
       set value = v_products,
           updated_at = now()
     where key = 'products';
  end if;

  return new;
end;
$$;

drop trigger if exists orders_sync_stock_on_return on public.orders;
create trigger orders_sync_stock_on_return
after update on public.orders
for each row execute function public.sync_stock_on_return();

-- ---------------------------------------------------- 4. return photo uploads --
-- Customers upload compressed photos to media/returns/* before the RPC call.
-- Public read already exists on the media bucket; this only opens inserts under
-- the returns/ prefix to anonymous visitors.
drop policy if exists "media_return_photos_insert" on storage.objects;
create policy "media_return_photos_insert" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'media' and name like 'returns/%');
