-- Customer accounts + OTP password reset
-- Run once in Supabase: Dashboard -> SQL Editor -> New query -> paste -> Run.
-- Safe to run again (everything is idempotent).
--
-- Why this file exists
-- --------------------
-- Customer accounts used to live only in the browser's localStorage with a
-- plaintext password. That made "forgot password" impossible to verify for
-- real. This migration moves customer accounts to Postgres:
--   * passwords are stored as bcrypt hashes (pgcrypto),
--   * a 6-digit OTP (hashed, 10 minutes, max 5 attempts, rate limited) is
--     created by the trusted server (Vercel function, service_role) and mailed
--     to the email on the account,
--   * a valid OTP yields a single-use reset ticket (15 minutes) that sets the
--     new password,
--   * customers still sign in with mobile number + password on the same row,
--     so a reset keeps the same account, name, email and order history.
--
-- The browser only calls customer_register / customer_login /
-- customer_update_profile through the public anon key. The OTP functions are
-- NOT callable by anon or authenticated roles; only service_role can run them
-- (the API endpoint never returns the OTP code to the browser).

create extension if not exists pgcrypto with schema extensions;

-- ------------------------------------------------------------- 1. customers --
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  phone text not null unique,
  name text not null default '',
  email text,
  address text not null default '',
  password_hash text not null,
  legacy_id text,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- If the table already existed from an older partial run, make sure every
-- column the RPCs below rely on is present before those functions are created.
alter table public.customers add column if not exists name text not null default '';
alter table public.customers add column if not exists email text;
alter table public.customers add column if not exists address text not null default '';
alter table public.customers add column if not exists legacy_id text;
alter table public.customers add column if not exists last_login_at timestamptz;
alter table public.customers add column if not exists created_at timestamptz not null default now();
alter table public.customers add column if not exists updated_at timestamptz not null default now();

-- Emails are stored lowercase. Empty means "no email on file".
create unique index if not exists customers_email_unique
  on public.customers (lower(email))
  where email is not null and email <> '';

alter table public.customers enable row level security;

drop policy if exists customers_admin_select on public.customers;
create policy customers_admin_select on public.customers
  for select to authenticated
  using (public.is_admin());

drop policy if exists customers_admin_update on public.customers;
create policy customers_admin_update on public.customers
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

revoke all on table public.customers from anon;

-- ------------------------------------------- 2. OTP codes + reset tickets --
create table if not exists public.customer_password_otps (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  code_hash text not null,
  attempts integer not null default 0,
  max_attempts integer not null default 5,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists customer_password_otps_customer_idx
  on public.customer_password_otps (customer_id, created_at desc);
alter table public.customer_password_otps enable row level security;
revoke all on table public.customer_password_otps from anon, authenticated;

create table if not exists public.customer_password_resets (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  ticket_hash text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists customer_password_resets_customer_idx
  on public.customer_password_resets (customer_id, created_at desc);
alter table public.customer_password_resets enable row level security;
revoke all on table public.customer_password_resets from anon, authenticated;

-- ------------------------------------------------------------- 3. helpers --
-- Matches src/utils/phone.js: 01XXXXXXXXX, +8801XXXXXXXXX, 8801XXXXXXXXX and
-- 1XXXXXXXXX (10 digits) all normalize to the 11-digit local form.
create or replace function public.normalize_bd_phone(p text)
returns text
language sql
immutable
as $$
  select case
    when d ~ '^01[3-9][0-9]{8}$' then d
    when d ~ '^8801[3-9][0-9]{8}$' then '0' || substr(d, 4)
    when d ~ '^1[3-9][0-9]{8}$' then '0' || d
    else null
  end
  from (select regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g') as d) s;
$$;

create or replace function public.valid_customer_email(p text)
returns boolean
language sql
immutable
as $$
  select coalesce(p ~* '^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$', false);
$$;

-- Public shape of a customer row (never includes the password hash).
create or replace function public.customer_json(c public.customers)
returns jsonb
language sql
stable
as $$
  select jsonb_build_object(
    'id', c.id,
    'name', c.name,
    'phone', c.phone,
    'email', coalesce(c.email, ''),
    'address', coalesce(c.address, ''),
    'legacyId', c.legacy_id,
    'createdAt', c.created_at
  );
$$;

-- -------------------------------------------------- 4. public account RPCs --

create or replace function public.customer_register(
  p_name text,
  p_phone text,
  p_email text,
  p_password text,
  p_legacy_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_phone text := public.normalize_bd_phone(p_phone);
  v_email text := lower(trim(coalesce(p_email, '')));
  v_name text := trim(coalesce(p_name, ''));
  v_customer public.customers;
begin
  if v_phone is null then
    return jsonb_build_object('ok', false, 'code', 'invalid_phone');
  end if;
  if v_name = '' then
    return jsonb_build_object('ok', false, 'code', 'invalid_name');
  end if;
  if length(coalesce(p_password, '')) < 6 then
    return jsonb_build_object('ok', false, 'code', 'weak_password');
  end if;
  if v_email <> '' and not public.valid_customer_email(v_email) then
    return jsonb_build_object('ok', false, 'code', 'invalid_email');
  end if;
  if exists (select 1 from public.customers where phone = v_phone) then
    return jsonb_build_object('ok', false, 'code', 'phone_taken');
  end if;
  if v_email <> '' and exists (select 1 from public.customers where lower(email) = v_email) then
    return jsonb_build_object('ok', false, 'code', 'email_taken');
  end if;

  insert into public.customers (phone, name, email, password_hash, legacy_id)
  values (
    v_phone,
    v_name,
    nullif(v_email, ''),
    crypt(p_password, gen_salt('bf', 10)),
    nullif(trim(coalesce(p_legacy_id, '')), '')
  )
  returning * into v_customer;

  return jsonb_build_object('ok', true, 'customer', public.customer_json(v_customer));
exception
  when unique_violation then
    return jsonb_build_object('ok', false, 'code', 'phone_taken');
end;
$$;

create or replace function public.customer_login(p_phone text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_phone text := public.normalize_bd_phone(p_phone);
  v_customer public.customers;
begin
  if v_phone is null or coalesce(p_password, '') = '' then
    return jsonb_build_object('ok', false, 'code', 'invalid_credentials');
  end if;

  select * into v_customer from public.customers where phone = v_phone;
  if not found or v_customer.password_hash <> crypt(p_password, v_customer.password_hash) then
    return jsonb_build_object('ok', false, 'code', 'invalid_credentials');
  end if;

  update public.customers set last_login_at = now() where id = v_customer.id;
  return jsonb_build_object('ok', true, 'customer', public.customer_json(v_customer));
end;
$$;

-- Profile edits need the current password so nobody can take over an account
-- (or point its recovery email at their own inbox) just by knowing the phone.
create or replace function public.customer_update_profile(
  p_phone text,
  p_password text,
  p_name text,
  p_new_phone text,
  p_email text,
  p_address text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_phone text := public.normalize_bd_phone(p_phone);
  v_new_phone text := public.normalize_bd_phone(p_new_phone);
  v_email text := lower(trim(coalesce(p_email, '')));
  v_customer public.customers;
begin
  if v_phone is null then
    return jsonb_build_object('ok', false, 'code', 'invalid_phone');
  end if;

  select * into v_customer from public.customers where phone = v_phone;
  if not found or v_customer.password_hash <> crypt(coalesce(p_password, ''), v_customer.password_hash) then
    return jsonb_build_object('ok', false, 'code', 'invalid_password');
  end if;

  if v_new_phone is null then
    return jsonb_build_object('ok', false, 'code', 'invalid_phone');
  end if;
  if v_new_phone <> v_customer.phone
     and exists (select 1 from public.customers where phone = v_new_phone) then
    return jsonb_build_object('ok', false, 'code', 'phone_taken');
  end if;

  if v_email <> '' and not public.valid_customer_email(v_email) then
    return jsonb_build_object('ok', false, 'code', 'invalid_email');
  end if;
  if v_email <> '' and exists (
    select 1 from public.customers where lower(email) = v_email and id <> v_customer.id
  ) then
    return jsonb_build_object('ok', false, 'code', 'email_taken');
  end if;

  update public.customers
     set name = coalesce(nullif(trim(coalesce(p_name, '')), ''), name),
         phone = v_new_phone,
         email = nullif(v_email, ''),
         address = coalesce(p_address, address),
         updated_at = now()
   where id = v_customer.id
  returning * into v_customer;

  return jsonb_build_object('ok', true, 'customer', public.customer_json(v_customer));
exception
  when unique_violation then
    return jsonb_build_object('ok', false, 'code', 'phone_taken');
end;
$$;

-- ------------------------------------------- 5. trusted recovery RPCs -----
-- Only service_role (the Vercel API endpoint) may execute these.

-- Creates a fresh 6-digit OTP and returns it ONCE to the server so it can be
-- mailed. It is never returned to the browser.
create or replace function public.customer_otp_create(p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_phone text := public.normalize_bd_phone(p_phone);
  v_customer public.customers;
  v_last timestamptz;
  v_recent integer;
  v_bytes bytea;
  v_code text;
  v_otp_id uuid;
begin
  if v_phone is null then
    return jsonb_build_object('ok', false, 'code', 'invalid_phone');
  end if;

  -- Housekeeping: keep only the last day of codes/tickets.
  delete from public.customer_password_otps where created_at < now() - interval '1 day';
  delete from public.customer_password_resets where created_at < now() - interval '1 day';

  select * into v_customer from public.customers where phone = v_phone;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'no_account');
  end if;
  if coalesce(v_customer.email, '') = '' then
    return jsonb_build_object('ok', false, 'code', 'no_email');
  end if;

  select max(created_at) into v_last
    from public.customer_password_otps
   where customer_id = v_customer.id;
  if v_last is not null and v_last > now() - interval '45 seconds' then
    return jsonb_build_object(
      'ok', false, 'code', 'cooldown',
      'retry_after', greatest(1, ceil(extract(epoch from (v_last + interval '45 seconds' - now())))::int)
    );
  end if;

  select count(*) into v_recent
    from public.customer_password_otps
   where customer_id = v_customer.id and created_at > now() - interval '1 hour';
  if v_recent >= 6 then
    return jsonb_build_object('ok', false, 'code', 'rate_limited', 'retry_after', 900);
  end if;

  -- A new code always replaces older ones.
  update public.customer_password_otps
     set consumed_at = now()
   where customer_id = v_customer.id and consumed_at is null;

  v_bytes := gen_random_bytes(4);
  v_code := lpad((
    (get_byte(v_bytes, 0)::bigint * 16777216
     + get_byte(v_bytes, 1)::bigint * 65536
     + get_byte(v_bytes, 2)::bigint * 256
     + get_byte(v_bytes, 3)::bigint) % 1000000
  )::text, 6, '0');

  insert into public.customer_password_otps (customer_id, code_hash, expires_at)
  values (v_customer.id, crypt(v_code, gen_salt('bf', 8)), now() + interval '10 minutes')
  returning id into v_otp_id;

  return jsonb_build_object(
    'ok', true,
    'otp_id', v_otp_id,
    'code', v_code,
    'email', v_customer.email,
    'name', v_customer.name
  );
end;
$$;

-- Remove an OTP when the email could not be delivered, so the customer can
-- retry immediately instead of being stuck in the cooldown window.
create or replace function public.customer_otp_delete(p_otp_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  delete from public.customer_password_otps where id = p_otp_id;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.customer_otp_verify(p_phone text, p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_phone text := public.normalize_bd_phone(p_phone);
  v_code text := trim(coalesce(p_code, ''));
  v_otp public.customer_password_otps;
  v_ticket text;
begin
  if v_phone is null then
    return jsonb_build_object('ok', false, 'code', 'invalid_phone');
  end if;
  if v_code !~ '^[0-9]{6}$' then
    return jsonb_build_object('ok', false, 'code', 'invalid_code');
  end if;

  select o.* into v_otp
    from public.customer_password_otps o
    join public.customers c on c.id = o.customer_id
   where c.phone = v_phone and o.consumed_at is null
   order by o.created_at desc
   limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'no_code');
  end if;
  if v_otp.expires_at < now() then
    update public.customer_password_otps set consumed_at = now() where id = v_otp.id;
    return jsonb_build_object('ok', false, 'code', 'expired');
  end if;
  if v_otp.attempts >= v_otp.max_attempts then
    update public.customer_password_otps set consumed_at = now() where id = v_otp.id;
    return jsonb_build_object('ok', false, 'code', 'too_many_attempts');
  end if;

  if v_otp.code_hash <> crypt(v_code, v_otp.code_hash) then
    if v_otp.attempts + 1 >= v_otp.max_attempts then
      update public.customer_password_otps
         set attempts = attempts + 1, consumed_at = now()
       where id = v_otp.id;
      return jsonb_build_object('ok', false, 'code', 'too_many_attempts');
    end if;
    update public.customer_password_otps set attempts = attempts + 1 where id = v_otp.id;
    return jsonb_build_object('ok', false, 'code', 'invalid_code');
  end if;

  update public.customer_password_otps set consumed_at = now() where id = v_otp.id;

  v_ticket := encode(gen_random_bytes(32), 'hex');
  insert into public.customer_password_resets (customer_id, ticket_hash, expires_at)
  values (
    v_otp.customer_id,
    encode(digest(v_ticket, 'sha256'), 'hex'),
    now() + interval '15 minutes'
  );

  return jsonb_build_object('ok', true, 'ticket', v_ticket, 'expires_in', 900);
end;
$$;

create or replace function public.customer_reset_password(p_ticket text, p_new_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_ticket text := trim(coalesce(p_ticket, ''));
  v_reset public.customer_password_resets;
begin
  if length(coalesce(p_new_password, '')) < 6 then
    return jsonb_build_object('ok', false, 'code', 'weak_password');
  end if;
  if v_ticket = '' then
    return jsonb_build_object('ok', false, 'code', 'invalid_ticket');
  end if;

  select * into v_reset
    from public.customer_password_resets
   where ticket_hash = encode(digest(v_ticket, 'sha256'), 'hex')
     and used_at is null
   limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'invalid_ticket');
  end if;
  if v_reset.expires_at < now() then
    update public.customer_password_resets set used_at = now() where id = v_reset.id;
    return jsonb_build_object('ok', false, 'code', 'invalid_ticket');
  end if;

  update public.customers
     set password_hash = crypt(p_new_password, gen_salt('bf', 10)),
         updated_at = now()
   where id = v_reset.customer_id;

  -- Single-use: burn this ticket and every other pending one, plus any OTP.
  update public.customer_password_resets
     set used_at = coalesce(used_at, now())
   where customer_id = v_reset.customer_id;
  delete from public.customer_password_otps where customer_id = v_reset.customer_id;

  return jsonb_build_object('ok', true);
end;
$$;

-- ------------------------------------------------------------- 6. grants --
-- Account RPCs are for the storefront (anon key).
revoke all on function public.customer_register(text, text, text, text, text) from public;
grant execute on function public.customer_register(text, text, text, text, text) to anon, authenticated;

revoke all on function public.customer_login(text, text) from public;
grant execute on function public.customer_login(text, text) to anon, authenticated;

revoke all on function public.customer_update_profile(text, text, text, text, text, text) from public;
grant execute on function public.customer_update_profile(text, text, text, text, text, text) to anon, authenticated;

revoke all on function public.customer_json(public.customers) from public;
revoke all on function public.normalize_bd_phone(text) from public;
revoke all on function public.valid_customer_email(text) from public;

-- Recovery RPCs are for the server endpoint (service_role) only.
revoke all on function public.customer_otp_create(text) from public, anon, authenticated;
grant execute on function public.customer_otp_create(text) to service_role;

revoke all on function public.customer_otp_delete(uuid) from public, anon, authenticated;
grant execute on function public.customer_otp_delete(uuid) to service_role;

revoke all on function public.customer_otp_verify(text, text) from public, anon, authenticated;
grant execute on function public.customer_otp_verify(text, text) to service_role;

revoke all on function public.customer_reset_password(text, text) from public, anon, authenticated;
grant execute on function public.customer_reset_password(text, text) to service_role;

-- Ask PostgREST to pick up new/changed functions immediately so the browser
-- never gets "function not found" from a stale schema cache.
notify pgrst, 'reload schema';
