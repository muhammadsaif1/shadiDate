-- Phase 6 (Stream B): manual offline payments — vendor bank accounts,
-- platform payment accounts, payment submissions (booking token XOR vendor
-- premium), premium requests, temporary payment screenshots, and a
-- self-booking guard on bookings.
--
-- RUN ORDER: after 0001–0006 (0006 then 0007). Additive only: no existing
-- table/column is dropped or rewritten, no genuine data is deleted, and the
-- legacy public.payments flow keeps working for bookings made before this
-- migration. Safe to re-run (if not exists / drop policy if exists).
-- App code fails gracefully with a clear EN/UR "payment setup not finished"
-- message while these tables are missing, so deploying code before running
-- this migration does not break booking/promotions pages.
--
-- PRIVACY / SECURITY MODEL (read before touching policies):
-- * Bank account numbers + IBANs are stored ONLY as AES-256-GCM ciphertext
--   (account_number_encrypted / iban_encrypted, key BANK_ENCRYPTION_KEY,
--   falling back to CNIC_ENCRYPTION_KEY — see src/lib/bank.ts). Masked
--   display fields (••••1234) are safe for lists. Encrypted columns are
--   column-revoked from anon/authenticated, so even the account owner
--   cannot read ciphertext directly; decryption happens server-side only,
--   and a full IBAN is returned only to (a) the customer of a booking at
--   its payment stage, or (b) the vendor paying for their own premium
--   request. Bank details are never public.
-- * Payment screenshots live ONLY in the private bucket "payment-temp",
--   addressed by payment_submissions.screenshot_path (a path, never a URL).
--   The bucket intentionally has NO client storage policies: all access is
--   through server routes (service role) after auth checks, admins get a
--   5-minute signed URL per view, and the file + path are deleted/nulled
--   on verify/reject/cancel and by /api/cron/payment-cleanup at expiry.
--   Limitation (same as chat-temp): deletion cannot recall a copy someone
--   already downloaded, and an issued signed URL stays valid for its
--   5 minutes.
-- * No prices, bank details or contacts are seeded here. Premium prices
--   stay in public.vendor_plans (0005); platform/vendor accounts are
--   entered by admin/vendors in the app.
--
-- ROLLBACK (manual, only if Phase 6 payments must be removed entirely;
-- this destroys payment-submission history, so export first):
--   drop trigger if exists bookings_no_self_booking on public.bookings;
--   drop function if exists public.guard_no_self_booking();
--   drop table if exists public.payment_submissions;
--   drop table if exists public.premium_requests;
--   drop table if exists public.vendor_bank_accounts;
--   drop table if exists public.platform_payment_accounts;
--   -- delete objects in bucket 'payment-temp' via dashboard/API, then:
--   -- delete from storage.buckets where id = 'payment-temp';

create extension if not exists pgcrypto;

-- ------------------------------------------------- vendor bank accounts
create table if not exists public.vendor_bank_accounts (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.vendors(id) on delete cascade,
  -- Denormalised owner for simple, non-recursive RLS (kept in sync by API;
  -- vendors.owner_id is immutable via the 0005 guard trigger).
  owner_id uuid not null references auth.users(id) on delete cascade,
  bank_name text not null check (char_length(bank_name) between 2 and 80),
  holder_name text not null check (char_length(holder_name) between 2 and 120),
  -- AES-256-GCM ciphertext only (iv.tag.data base64). Never plaintext.
  account_number_encrypted text,
  iban_encrypted text,
  -- Masked display fields, safe to show in lists (e.g. ••••8901).
  account_masked text,
  iban_masked text,
  last4 text check (last4 is null or char_length(last4) <= 4),
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (account_number_encrypted is not null or iban_encrypted is not null)
);
-- At most one active default account per vendor.
create unique index if not exists vendor_bank_accounts_one_default_idx
  on public.vendor_bank_accounts(vendor_id) where is_default and is_active;
create index if not exists vendor_bank_accounts_vendor_idx
  on public.vendor_bank_accounts(vendor_id, is_active, is_default);
create index if not exists vendor_bank_accounts_owner_idx
  on public.vendor_bank_accounts(owner_id);

-- ----------------------------------------------- platform payment accounts
-- Where vendors pay ShadiDate for premium plans. Admin-managed only.
create table if not exists public.platform_payment_accounts (
  id uuid primary key default gen_random_uuid(),
  label text not null check (char_length(label) between 2 and 80),
  bank_name text not null check (char_length(bank_name) between 2 and 80),
  holder_name text not null check (char_length(holder_name) between 2 and 120),
  account_number_encrypted text,
  iban_encrypted text,
  account_masked text,
  iban_masked text,
  last4 text check (last4 is null or char_length(last4) <= 4),
  instructions text check (instructions is null or char_length(instructions) <= 500),
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (account_number_encrypted is not null or iban_encrypted is not null)
);
create unique index if not exists platform_payment_accounts_one_default_idx
  on public.platform_payment_accounts((true)) where is_default and is_active;
create index if not exists platform_payment_accounts_active_idx
  on public.platform_payment_accounts(is_active, is_default);

-- ------------------------------------------------------- premium requests
-- A vendor asking to buy a vendor_plans plan. Amount is a snapshot of the
-- DB plan price at request time (never client-supplied). The plan itself
-- activates only after an admin verifies the linked payment submission.
create table if not exists public.premium_requests (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.vendors(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  plan_code text not null references public.vendor_plans(code),
  amount_pkr int not null check (amount_pkr >= 0),
  status text not null default 'pending'
    check (status in ('pending','approved','rejected','cancelled','expired')),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  review_reason text check (review_reason is null or char_length(review_reason) <= 500),
  expires_at timestamptz not null default (now() + interval '14 days'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- One live request per vendor+plan (API checks too; race backstop).
create unique index if not exists premium_requests_one_pending_idx
  on public.premium_requests(vendor_id, plan_code) where status = 'pending';
create index if not exists premium_requests_vendor_idx
  on public.premium_requests(vendor_id, created_at desc);
create index if not exists premium_requests_owner_idx
  on public.premium_requests(owner_id, created_at desc);
create index if not exists premium_requests_status_idx
  on public.premium_requests(status, created_at desc);

-- ---------------------------------------------------- payment submissions
-- One offline payment claim: booking token XOR premium plan. The payer
-- pays outside the app (bank/Easypaisa/JazzCash), submits the transaction
-- reference (required) and optionally a screenshot (temporary, private).
-- Status stays 'pending' until an admin manually verifies the money was
-- received; nothing is auto-confirmed.
create table if not exists public.payment_submissions (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid references public.bookings(id) on delete cascade,
  premium_request_id uuid references public.premium_requests(id) on delete cascade,
  payer_id uuid not null references auth.users(id) on delete cascade,
  -- Payee snapshots for admin review / self-verification checks.
  payee_vendor_id uuid references public.vendors(id) on delete set null,
  vendor_bank_account_id uuid references public.vendor_bank_accounts(id) on delete set null,
  platform_payment_account_id uuid references public.platform_payment_accounts(id) on delete set null,
  method text not null default 'bank'
    check (method in ('bank','easypaisa','jazzcash','other')),
  txn_reference text not null check (char_length(txn_reference) between 3 and 80),
  -- Uppercase, spaces/dashes stripped — duplicate-reference detection.
  txn_reference_normalized text not null,
  amount_pkr int not null check (amount_pkr > 0),
  status text not null default 'pending'
    check (status in ('pending','verified','rejected','cancelled','expired')),
  -- Path inside private bucket "payment-temp" ONLY (never a URL).
  -- Nulled when the file is deleted on decision/cancel/expiry.
  screenshot_path text,
  screenshot_expires_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  rejection_reason text check (rejection_reason is null or char_length(rejection_reason) <= 500),
  internal_notes text check (internal_notes is null or char_length(internal_notes) <= 1000),
  expires_at timestamptz not null default (now() + interval '14 days'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Exactly one purpose: booking token XOR premium request.
  check ((booking_id is not null) <> (premium_request_id is not null)),
  -- Reviewer can never be the payer (API also blocks payee-owner review).
  check (reviewed_by is null or reviewed_by <> payer_id)
);
-- One live claim per booking / per premium request.
create unique index if not exists payment_submissions_one_pending_booking_idx
  on public.payment_submissions(booking_id)
  where status = 'pending' and booking_id is not null;
create unique index if not exists payment_submissions_one_pending_premium_idx
  on public.payment_submissions(premium_request_id)
  where status = 'pending' and premium_request_id is not null;
-- A transaction reference can back only one live/verified payment:
-- stops the same receipt being reused for another booking/plan.
create unique index if not exists payment_submissions_txn_unique_idx
  on public.payment_submissions(txn_reference_normalized)
  where status in ('pending','verified');
create index if not exists payment_submissions_status_idx
  on public.payment_submissions(status, created_at desc);
create index if not exists payment_submissions_payer_idx
  on public.payment_submissions(payer_id, created_at desc);
create index if not exists payment_submissions_booking_idx
  on public.payment_submissions(booking_id);
create index if not exists payment_submissions_premium_idx
  on public.payment_submissions(premium_request_id);
create index if not exists payment_submissions_screenshot_expiry_idx
  on public.payment_submissions(screenshot_expires_at)
  where screenshot_path is not null;
create index if not exists payment_submissions_expiry_idx
  on public.payment_submissions(expires_at) where status = 'pending';

-- ------------------------------------------------------- self-booking ban
-- A vendor owner must never book their own vendor. Frontend hides/disables
-- the booking action and the booking API rejects it; this trigger is the
-- DB backstop for any other write path. Only fires when the customer or
-- vendor actually changes, so historical rows stay updatable.
create or replace function public.guard_no_self_booking()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_owner uuid;
begin
  if tg_op = 'UPDATE'
     and new.customer_id = old.customer_id and new.vendor_id = old.vendor_id then
    return new;
  end if;
  select owner_id into v_owner from public.vendors where id = new.vendor_id;
  if v_owner is not null and v_owner = new.customer_id then
    raise exception 'self_booking_not_allowed'
      using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists bookings_no_self_booking on public.bookings;
create trigger bookings_no_self_booking
  before insert or update on public.bookings
  for each row execute function public.guard_no_self_booking();

-- ------------------------------------------------------------------- RLS
-- Server routes use the service role after their own checks; these
-- policies protect any direct client (anon/authenticated) access.
alter table public.vendor_bank_accounts enable row level security;
alter table public.platform_payment_accounts enable row level security;
alter table public.premium_requests enable row level security;
alter table public.payment_submissions enable row level security;

-- Ciphertext is never client-readable, even by the owner/admin via RLS:
-- decryption is server-side only. (Masked fields remain readable per RLS.)
revoke select (account_number_encrypted, iban_encrypted)
  on public.vendor_bank_accounts from anon, authenticated;
revoke select (account_number_encrypted, iban_encrypted)
  on public.platform_payment_accounts from anon, authenticated;
-- Screenshot paths / internal notes are server+admin only.
revoke select (screenshot_path, internal_notes)
  on public.payment_submissions from anon, authenticated;

-- Vendor bank accounts: owner + admin only. Customers NEVER read this
-- table directly — the booking payment screen gets the destination from
-- a server route after a booking-ownership check.
drop policy if exists vendor_bank_accounts_owner_read on public.vendor_bank_accounts;
create policy vendor_bank_accounts_owner_read on public.vendor_bank_accounts
  for select using (owner_id = auth.uid() or public.is_admin());
drop policy if exists vendor_bank_accounts_owner_write on public.vendor_bank_accounts;
create policy vendor_bank_accounts_owner_write on public.vendor_bank_accounts
  for all
  using (owner_id = auth.uid() or public.is_admin())
  with check (public.is_admin() or (
    owner_id = auth.uid()
    and exists(select 1 from public.vendors v
      where v.id = vendor_id and v.owner_id = auth.uid())));

-- Platform accounts: admin only for direct clients. Vendors paying for
-- premium receive the destination from a server route, not this table.
drop policy if exists platform_payment_accounts_admin_all on public.platform_payment_accounts;
create policy platform_payment_accounts_admin_all on public.platform_payment_accounts
  for all using (public.is_admin()) with check (public.is_admin());

-- Premium requests: owner reads own; writes via server routes / admin.
drop policy if exists premium_requests_owner_read on public.premium_requests;
create policy premium_requests_owner_read on public.premium_requests
  for select using (owner_id = auth.uid() or public.is_admin());
drop policy if exists premium_requests_admin_write on public.premium_requests;
create policy premium_requests_admin_write on public.premium_requests
  for all using (public.is_admin()) with check (public.is_admin());

-- Payment submissions: payer reads own; payee vendor owner reads payments
-- for their bookings (masked columns only — see revokes above); admin all.
-- Inserts/updates go through server routes (amount/reference/duplicate
-- checks) or admin; no direct client insert/update policy on purpose.
drop policy if exists payment_submissions_parties_read on public.payment_submissions;
create policy payment_submissions_parties_read on public.payment_submissions
  for select using (
    payer_id = auth.uid() or public.is_admin()
    or exists(select 1 from public.vendors v
      where v.id = payee_vendor_id and v.owner_id = auth.uid()));
drop policy if exists payment_submissions_admin_write on public.payment_submissions;
create policy payment_submissions_admin_write on public.payment_submissions
  for all using (public.is_admin()) with check (public.is_admin());

-- --------------------------------------------------------------- storage
-- Private bucket, service-role only: NO storage.objects policies are
-- created on purpose, so anon/authenticated clients get nothing directly;
-- 5-minute signed URLs are minted server-side for admins only.
insert into storage.buckets(id, name, public) values ('payment-temp','payment-temp', false)
  on conflict (id) do update set public = false;

-- ------------------------------------------------- dispute statuses (0006)
-- Guarded: only if 0006 already ran. Run order remains 0006 THEN 0007.
do $$
begin
  if to_regclass('public.disputes') is not null then
    alter table public.disputes drop constraint if exists disputes_status_check;
    alter table public.disputes add constraint disputes_status_check
      check (status in ('open','under_review','awaiting_user','awaiting_vendor',
                        'resolved','rejected','closed'));
    drop index if exists public.disputes_one_open_per_booking_idx;
    create unique index disputes_one_open_per_booking_idx
      on public.disputes(booking_id)
      where status in ('open','under_review','awaiting_user','awaiting_vendor');
  end if;
end $$;
