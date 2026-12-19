-- E-Shop public store view and private base-table protection
-- Run once in Supabase: Dashboard -> SQL Editor -> New query -> paste -> Run.
-- Safe to run again.
--
-- Why this file exists
-- --------------------
-- The storefront read the shared `store` table with the public anon key.
-- Because `store_read` allowed every row, anyone could also fetch private
-- business data: settings.expenses, settings.staff, settings.investments and
-- per-product purchase cost / supplier fields (buyPrice, supplierId, ...).
--
-- This migration:
--   1. creates `store_public`, a read-only view that strips those private
--      fields while keeping all storefront data (including selling prices,
--      stock, images, categories, coupons, pages, banners, etc.);
--   2. restricts the base `store` table to signed-in admins only;
--   3. grants anon/authenticated SELECT only on the sanitized view.
--
-- The admin panel keeps reading the full base table with its Supabase admin
-- session, and server functions use the service role directly on `store`.

create or replace view public.store_public
with (security_invoker = false) as
select
  s.key,
  case s.key
    when 'settings' then
      coalesce(s.value, '{}'::jsonb) - 'expenses' - 'staff' - 'investments'
    when 'products' then
      coalesce(
        (
          select jsonb_agg(
            case
              when jsonb_typeof(p) = 'object' then
                p
                  - 'buyPrice'
                  - 'supplierId'
                  - 'supplierName'
                  - 'supplierSku'
                  - 'supplierCategory'
                  - 'supplierSection'
                  - 'supplierSubSection'
              else p
            end
            order by ord
          )
          from jsonb_array_elements(coalesce(s.value, '[]'::jsonb)) with ordinality as t(p, ord)
        ),
        '[]'::jsonb
      )
    else s.value
  end as value,
  s.updated_at
from public.store s;

-- The view runs with its owner's rights (postgres owns `store` and bypasses
-- RLS), so anon can read the sanitized rows without direct table access.
alter view public.store_public set (security_invoker = false);
revoke all on public.store_public from public, anon, authenticated;
grant select on public.store_public to anon, authenticated;

-- Base table: only the existing admin policy remains; remove public read and
-- revoke direct privileges from anon.
drop policy if exists "store_read" on public.store;
drop policy if exists "store_admin_write" on public.store;
create policy "store_admin_write" on public.store
  for all
  using (public.is_admin())
  with check (public.is_admin());

revoke all on public.store from anon;
