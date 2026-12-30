-- Phase 2: bookings/payments/contracts/reminders/reviews hardening + indexes.
-- Run after 0001_init.sql and 0002_phase1_5.sql.
-- SECURITY FIXES vs Phase 1 policies (found in audit):
--  * bookings_update_parties let a customer set own booking to token_paid.
--  * vendors_owner_write let an owner approve own listing / change commission.
--  * reviews insert let any customer review any vendor.
--  * vendor contact + NIC ciphertext columns were readable via table SELECT.

-- ---------- Reminders ----------
create table if not exists public.reminders (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  kind text not null, remind_on date not null,
  channel text not null default 'whatsapp',
  status text not null default 'scheduled', -- scheduled|queued|sent|failed|cancelled
  queued_at timestamptz, sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (booking_id, kind)
);
alter table public.reminders enable row level security;
create policy reminders_parties_read on public.reminders for select using (
  public.is_admin() or exists(select 1 from public.bookings b where b.id=booking_id and b.customer_id=auth.uid()));
create policy reminders_customer_create on public.reminders for insert with check (
  exists(select 1 from public.bookings b where b.id=booking_id and b.customer_id=auth.uid()));
create index if not exists reminders_due_idx on public.reminders(status, remind_on);

-- ---------- Payments extra fields + insert policy ----------
alter table public.payments add column if not exists verified_by uuid references auth.users(id);
alter table public.payments add column if not exists verified_at timestamptz;
drop policy if exists payments_customer_create on public.payments;
create policy payments_customer_create on public.payments for insert with check (
  status='pending' and exists(select 1 from public.bookings b where b.id=booking_id and b.customer_id=auth.uid()));
drop policy if exists payments_parties on public.payments;
create policy payments_parties on public.payments for select using (
  public.is_admin()
  or exists(select 1 from public.bookings b where b.id=booking_id and b.customer_id=auth.uid())
  or exists(select 1 from public.bookings b join public.vendors v on v.id=b.vendor_id
            where b.id=booking_id and v.owner_id=auth.uid()));

-- ---------- Contracts: vendor can read own contract too ----------
drop policy if exists contracts_parties on public.contracts;
create policy contracts_parties on public.contracts for select using (
  public.is_admin()
  or exists(select 1 from public.bookings b where b.id=booking_id and b.customer_id=auth.uid())
  or exists(select 1 from public.bookings b join public.vendors v on v.id=b.vendor_id
            where b.id=booking_id and v.owner_id=auth.uid()));

-- ---------- Bookings: no direct client UPDATE (server routes + service role) ----------
drop policy if exists bookings_update_parties on public.bookings;
create policy bookings_admin_update on public.bookings for update
  using (public.is_admin()) with check (public.is_admin());

-- ---------- Vendors: owner cannot self-approve or set commission ----------
create or replace function public.guard_vendor_privileged_columns()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if not public.is_admin() then
    if tg_op='INSERT' then
      new.status := case when new.status='pending_review' then 'pending_review' else 'draft' end;
      new.commission_rate := coalesce(nullif(new.commission_rate,0), 0.10);
      if new.commission_rate > 0.5 then new.commission_rate := 0.10; end if;
    else
      -- owner may move draft<->pending_review only; approval/suspension is admin
      if old.status in ('approved','suspended') and new.status <> old.status then
        new.status := old.status;
      end if;
      if new.status='approved' and old.status <> 'approved' then new.status := old.status; end if;
      new.commission_rate := old.commission_rate;
      new.owner_id := old.owner_id;
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists vendors_guard on public.vendors;
create trigger vendors_guard before insert or update on public.vendors
  for each row execute function public.guard_vendor_privileged_columns();

-- ---------- Reviews: only completed booking by its customer ----------
drop policy if exists reviews_customer_create on public.reviews;
create policy reviews_customer_create on public.reviews for insert with check (
  customer_id = auth.uid() and exists(
    select 1 from public.bookings b
    where b.id=booking_id and b.customer_id=auth.uid()
      and b.vendor_id=reviews.vendor_id and b.status='completed'));

-- ---------- Column privacy: contact + NIC secrets not client-readable ----------
-- App/API selects explicit safe columns; owner contact is served via server routes.
revoke select (contact_phone, whatsapp) on public.vendors from anon, authenticated;
revoke select (cnic_encrypted, front_path, back_path) on public.nic_verifications from anon, authenticated;

-- ---------- Public availability locks view (vendor+date only, no customer data) ----------
create or replace view public.booking_date_locks as
  select vendor_id, event_date from public.bookings
  where status in ('token_paid','confirmed');
grant select on public.booking_date_locks to anon, authenticated;

-- ---------- Images/availability: only for approved vendors (or owner/admin) ----------
drop policy if exists images_public on public.vendor_images;
create policy images_public on public.vendor_images for select using (
  exists(select 1 from public.vendors v where v.id=vendor_id
         and (v.status='approved' or v.owner_id=auth.uid())) or public.is_admin());
drop policy if exists availability_public on public.availability_blocks;
create policy availability_public on public.availability_blocks for select using (
  exists(select 1 from public.vendors v where v.id=vendor_id
         and (v.status='approved' or v.owner_id=auth.uid())) or public.is_admin());

-- ---------- Performance indexes ----------
create index if not exists vendors_public_search_idx on public.vendors(status, city_id, category_id);
create index if not exists vendors_slug_idx on public.vendors(slug);
create index if not exists bookings_customer_idx on public.bookings(customer_id, created_at desc);
create index if not exists bookings_vendor_date_idx on public.bookings(vendor_id, event_date);
create index if not exists bookings_status_idx on public.bookings(status);
create index if not exists payments_pending_idx on public.payments(status, created_at) where status='pending';
create index if not exists payments_booking_idx on public.payments(booking_id);
create index if not exists reviews_vendor_idx on public.reviews(vendor_id, created_at desc);
create index if not exists audit_entity_idx on public.audit_logs(entity, entity_id, created_at desc);
