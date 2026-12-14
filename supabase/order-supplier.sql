-- ResellerHub supplier status on orders
-- Run once in Supabase: Dashboard -> SQL Editor -> New query -> paste -> Run.
-- Safe to run again (idempotent).
--
-- Why this file exists
-- --------------------
-- COD orders are forwarded to ResellerHub automatically from the customer's
-- browser. Marking that order as "placed with the supplier" is a write to the
-- shared orders table, which only the admin session may perform - and the
-- customer is not the admin. Instead of shipping the service-role key to the
-- browser, this SECURITY DEFINER function lets the server record ONLY the
-- `supplierOrder` field, and only when the caller proves the order id plus the
-- full phone number (the same id + phone check used by track_order).

create or replace function public.set_order_supplier(
  p_id bigint,
  p_phone text,
  p_supplier jsonb
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  if p_supplier is null or jsonb_typeof(p_supplier) <> 'object' then
    return false;
  end if;

  update public.orders
     set data = jsonb_set(coalesce(data, '{}'::jsonb), '{supplierOrder}', p_supplier, true)
   where id = p_id
     and length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) >= 10
     and right(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 10)
       = right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10);

  get diagnostics v_count = row_count;
  return v_count > 0;
end;
$$;

grant execute on function public.set_order_supplier(bigint, text, jsonb) to anon, authenticated;
