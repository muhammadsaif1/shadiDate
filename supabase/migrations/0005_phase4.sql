-- Phase 4: vendor plans/subscriptions/featured, platform settings,
-- coupons (anti-bypass platform deals), webhook events, outbox worker fields.
-- Run after 0001-0004. Money/privilege columns stay server/admin controlled:
-- clients can read plans + own subscription/redemptions only; coupons and
-- settings have NO client read (server validates, prevents code enumeration).

-- ---------- Vendor plan + featured columns ----------
alter table public.vendors add column if not exists featured_until timestamptz;
alter table public.vendors add column if not exists plan_code text not null default 'free'
  check (plan_code in ('free','featured_monthly','featured_season'));
create index if not exists vendors_featured_idx
  on public.vendors(featured_until desc) where status = 'approved';

-- Extend the privileged-column guard: owners cannot self-feature, change
-- plan, approve themselves or set commission. Admins and the service role
-- (server routes after admin checks) can.
create or replace function public.guard_vendor_privileged_columns()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_admin() or coalesce(auth.role(), '') = 'service_role') then
    if tg_op = 'INSERT' then
      new.status := case when new.status = 'pending_review' then 'pending_review' else 'draft' end;
      new.commission_rate := coalesce(nullif(new.commission_rate, 0), 0.10);
      if new.commission_rate > 0.5 then new.commission_rate := 0.10; end if;
      new.featured_until := null;
      new.plan_code := 'free';
    else
      if old.status in ('approved','suspended') and new.status <> old.status then
        new.status := old.status;
      end if;
      if new.status = 'approved' and old.status <> 'approved' then new.status := old.status; end if;
      new.commission_rate := old.commission_rate;
      new.owner_id := old.owner_id;
      new.featured_until := old.featured_until;
      new.plan_code := old.plan_code;
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists vendors_guard on public.vendors;
create trigger vendors_guard before insert or update on public.vendors
  for each row execute function public.guard_vendor_privileged_columns();

-- ---------- Plans + subscriptions ----------
create table if not exists public.vendor_plans (
  code text primary key check (code in ('free','featured_monthly','featured_season')),
  name text not null, price_pkr int not null default 0 check (price_pkr >= 0),
  period_days int not null default 0 check (period_days >= 0),
  featured boolean not null default false,
  max_photos int not null default 6, max_packages int not null default 3,
  perks jsonb not null default '[]'::jsonb,
  is_active boolean not null default true, sort_order int not null default 0
);
insert into public.vendor_plans(code,name,price_pkr,period_days,featured,max_photos,max_packages,perks,sort_order) values
  ('free','Free listing',0,0,false,6,3,'["Public profile + packages","Availability calendar","Token bookings + contract"]',1),
  ('featured_monthly','Featured monthly',3000,30,true,20,8,'["Featured badge + top of search","20 photos, 8 packages","Platform-deal coupon eligibility"]',2),
  ('featured_season','Featured wedding season',12000,180,true,30,12,'["Featured for a full season","30 photos, 12 packages","Priority support"]',3)
on conflict (code) do nothing;
alter table public.vendor_plans enable row level security;
drop policy if exists plans_public_read on public.vendor_plans;
create policy plans_public_read on public.vendor_plans for select using (is_active or public.is_admin());
drop policy if exists plans_admin_write on public.vendor_plans;
create policy plans_admin_write on public.vendor_plans for all
  using (public.is_admin()) with check (public.is_admin());

create table if not exists public.vendor_subscriptions (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.vendors(id) on delete cascade,
  plan_code text not null references public.vendor_plans(code),
  status text not null default 'active'
    check (status in ('active','expired','cancelled','past_due')),
  starts_at timestamptz not null default now(), ends_at timestamptz,
  amount_pkr int not null default 0 check (amount_pkr >= 0),
  provider_ref text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists subscriptions_vendor_idx
  on public.vendor_subscriptions(vendor_id, status, ends_at);
alter table public.vendor_subscriptions enable row level security;
drop policy if exists subscriptions_owner_read on public.vendor_subscriptions;
create policy subscriptions_owner_read on public.vendor_subscriptions for select using (
  public.is_admin() or exists(select 1 from public.vendors v
    where v.id = vendor_id and v.owner_id = auth.uid()));
-- No client insert/update: activation only via admin/server after payment proof.

-- ---------- Platform settings (commission defaults, token rate) ----------
create table if not exists public.platform_settings (
  key text primary key, value jsonb not null,
  updated_by uuid references auth.users(id), updated_at timestamptz not null default now()
);
insert into public.platform_settings(key, value) values
  ('commission_defaults', '{"Halls & Marquees":0.05,"Caterers":0.07,"Decorators":0.08,"default":0.10}'::jsonb),
  ('token_rate', '0.20'::jsonb),
  ('featured_requires_approved', 'true'::jsonb)
on conflict (key) do nothing;
alter table public.platform_settings enable row level security;
drop policy if exists settings_admin_all on public.platform_settings;
create policy settings_admin_all on public.platform_settings for all
  using (public.is_admin()) with check (public.is_admin());
-- No public read: server routes read via service role and expose only
-- the specific safe values a page needs.

-- ---------- Coupons / platform deals (anti-bypass exclusive offers) ----------
create table if not exists public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code = upper(code) and char_length(code) between 3 and 40),
  description text,
  kind text not null check (kind in ('percent','fixed')),
  value numeric not null check (value > 0),
  min_total_pkr int not null default 0 check (min_total_pkr >= 0),
  max_discount_pkr int check (max_discount_pkr is null or max_discount_pkr > 0),
  starts_at timestamptz, ends_at timestamptz,
  max_uses int check (max_uses is null or max_uses > 0),
  uses_count int not null default 0 check (uses_count >= 0),
  per_user_limit int check (per_user_limit is null or per_user_limit > 0),
  vendor_id uuid references public.vendors(id) on delete cascade,
  category text, city text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (kind <> 'percent' or value <= 90),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);
alter table public.coupons enable row level security;
drop policy if exists coupons_admin_all on public.coupons;
create policy coupons_admin_all on public.coupons for all
  using (public.is_admin()) with check (public.is_admin());
-- Deliberately NO public select: codes must not be enumerable from the client.
-- Validation happens server-side (service role) in /api/coupons/validate.

create table if not exists public.coupon_redemptions (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references public.coupons(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  booking_id uuid references public.bookings(id) on delete set null,
  discount_pkr int not null check (discount_pkr >= 0),
  created_at timestamptz not null default now(),
  unique (coupon_id, booking_id)
);
create index if not exists redemptions_user_idx
  on public.coupon_redemptions(coupon_id, user_id);
alter table public.coupon_redemptions enable row level security;
drop policy if exists redemptions_own_read on public.coupon_redemptions;
create policy redemptions_own_read on public.coupon_redemptions for select
  using (user_id = auth.uid() or public.is_admin());
-- No client insert: redemption is recorded by the booking server route in
-- the same flow that increments uses_count (see redeem_coupon below).

-- Atomic redemption: row lock prevents two bookings racing past max_uses.
create or replace function public.redeem_coupon(
  p_coupon_id uuid, p_user_id uuid, p_booking_id uuid, p_discount_pkr int)
returns boolean language plpgsql security definer set search_path = public as $$
declare c public.coupons%rowtype; used_by_user int;
begin
  select * into c from public.coupons where id = p_coupon_id for update;
  if not found or not c.is_active then return false; end if;
  if c.starts_at is not null and now() < c.starts_at then return false; end if;
  if c.ends_at is not null and now() >= c.ends_at then return false; end if;
  if c.max_uses is not null and c.uses_count >= c.max_uses then return false; end if;
  if c.per_user_limit is not null then
    select count(*) into used_by_user from public.coupon_redemptions
      where coupon_id = p_coupon_id and user_id = p_user_id;
    if used_by_user >= c.per_user_limit then return false; end if;
  end if;
  insert into public.coupon_redemptions(coupon_id, user_id, booking_id, discount_pkr)
    values (p_coupon_id, p_user_id, p_booking_id, p_discount_pkr);
  update public.coupons set uses_count = uses_count + 1, updated_at = now()
    where id = p_coupon_id;
  return true;
end $$;
revoke all on function public.redeem_coupon(uuid, uuid, uuid, int) from public, anon, authenticated;

-- Booking records which deal was used (discount already in total_pkr).
alter table public.bookings add column if not exists coupon_code text;
alter table public.bookings add column if not exists discount_pkr int not null default 0
  check (discount_pkr >= 0);

-- ---------- Payment webhook events (idempotency / replay protection) ----------
create table if not exists public.webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null, event_id text not null, event_type text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'received'
    check (status in ('received','processed','ignored','failed')),
  created_at timestamptz not null default now(), processed_at timestamptz,
  unique (provider, event_id)
);
alter table public.webhook_events enable row level security;
drop policy if exists webhook_admin_read on public.webhook_events;
create policy webhook_admin_read on public.webhook_events for select
  using (public.is_admin());
-- Inserts only via server route (service role) after signature verification.

-- ---------- Message outbox worker fields (WhatsApp/email sending) ----------
alter table public.message_outbox add column if not exists attempts int not null default 0;
alter table public.message_outbox add column if not exists next_attempt_at timestamptz;
alter table public.message_outbox add column if not exists provider_message_id text;
alter table public.message_outbox add column if not exists last_error text;
alter table public.message_outbox drop constraint if exists message_outbox_status_check;
alter table public.message_outbox add constraint message_outbox_status_check
  check (status in ('queued','sending','sent','failed','cancelled'));
create index if not exists outbox_due_idx
  on public.message_outbox(status, next_attempt_at, created_at)
  where status in ('queued','failed');
