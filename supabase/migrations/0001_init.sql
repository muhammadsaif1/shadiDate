-- Wedding Vendor Calendar — Phase 1 schema
-- NIC images: PRIVATE Supabase Storage bucket "nic-documents" only (see bottom).
-- Never store NIC images as bytea/base64 in Postgres, never in public Cloudinary.
create extension if not exists pgcrypto;

create type public.app_role as enum ('customer','vendor','admin');
create type public.nic_status as enum ('not_started','pending','verified','rejected');
create type public.vendor_status as enum ('draft','pending_review','approved','suspended');
create type public.booking_status as enum ('enquiry','token_pending','token_paid','confirmed','completed','cancelled','refunded');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text, phone text, avatar_url text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  primary key (user_id, role)
);
create table public.nic_verifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  status public.nic_status not null default 'not_started',
  full_name text,
  cnic_encrypted text,            -- AES-256-GCM ciphertext, server-side only
  cnic_hash text,                 -- SHA-256 of 13 digits, duplicate detection
  cnic_masked text,               -- e.g. 35202-*******-1, safe for UI
  date_of_birth date, expiry_date date,
  front_path text, back_path text, -- private bucket object paths, NOT urls
  ocr_confidence numeric(4,3), ocr_provider text,
  reviewed_by uuid references auth.users(id), reviewed_at timestamptz, rejection_reason text,
  image_delete_after timestamptz, -- retention: delete images after verification + window
  images_deleted_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index nic_cnic_hash_unique on public.nic_verifications(cnic_hash) where cnic_hash is not null and status='verified';

create table public.cities (id uuid primary key default gen_random_uuid(), name text not null unique, slug text not null unique, is_active boolean not null default true);
create table public.categories (id uuid primary key default gen_random_uuid(), name text not null unique, slug text not null unique, sort_order int not null default 0);

create table public.vendors (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  business_name text not null, slug text not null unique,
  category_id uuid not null references public.categories(id),
  city_id uuid not null references public.cities(id),
  area text, description text, capacity int check (capacity is null or capacity > 0),
  starting_price_pkr int not null check (starting_price_pkr >= 0),
  commission_rate numeric(5,4) not null default 0.10 check (commission_rate >= 0 and commission_rate <= 0.5),
  status public.vendor_status not null default 'draft',
  is_demo boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.vendor_packages (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.vendors(id) on delete cascade,
  name text not null, description text, price_pkr int not null check (price_pkr >= 0),
  is_active boolean not null default true, created_at timestamptz not null default now()
);
create table public.vendor_images (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.vendors(id) on delete cascade,
  cloudinary_public_id text not null, url text not null, sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create table public.availability_blocks (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.vendors(id) on delete cascade,
  blocked_date date not null, reason text,
  created_at timestamptz not null default now(),
  unique (vendor_id, blocked_date)
);
create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  booking_code text not null unique,
  customer_id uuid not null references auth.users(id),
  vendor_id uuid not null references public.vendors(id),
  package_id uuid references public.vendor_packages(id),
  event_date date not null, guest_count int,
  total_pkr int not null check (total_pkr >= 0),
  token_pkr int not null check (token_pkr >= 0),
  commission_pkr int not null default 0,
  status public.booking_status not null default 'enquiry',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
-- Anti double-booking: one token-paid/confirmed booking per vendor per date.
create unique index bookings_no_double_booking
  on public.bookings(vendor_id, event_date)
  where status in ('token_paid','confirmed');
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  provider text not null, provider_ref text, amount_pkr int not null check (amount_pkr >= 0),
  status text not null default 'pending', created_at timestamptz not null default now()
);
create table public.contracts (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.bookings(id) on delete cascade,
  contract_code text not null unique, pdf_path text, -- private storage path
  terms_snapshot jsonb not null default '{}'::jsonb,
  issued_at timestamptz not null default now()
);
create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.bookings(id) on delete cascade,
  customer_id uuid not null references auth.users(id),
  vendor_id uuid not null references public.vendors(id),
  rating int not null check (rating between 1 and 5), body text,
  created_at timestamptz not null default now()
);
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid, action text not null, entity text not null, entity_id text,
  metadata jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);

-- Helpers
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path=public as
$$ select exists(select 1 from public.user_roles where user_id = auth.uid() and role='admin') $$;
create or replace function public.is_nic_verified() returns boolean language sql stable security definer set search_path=public as
$$ select exists(select 1 from public.nic_verifications where user_id = auth.uid() and status='verified') $$;

-- New user -> profile + customer role
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into public.profiles(id, full_name, avatar_url)
  values (new.id, new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'avatar_url')
  on conflict (id) do nothing;
  insert into public.user_roles(user_id, role) values (new.id,'customer') on conflict do nothing;
  insert into public.nic_verifications(user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- RLS: enable everywhere
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.nic_verifications enable row level security;
alter table public.cities enable row level security;
alter table public.categories enable row level security;
alter table public.vendors enable row level security;
alter table public.vendor_packages enable row level security;
alter table public.vendor_images enable row level security;
alter table public.availability_blocks enable row level security;
alter table public.bookings enable row level security;
alter table public.payments enable row level security;
alter table public.contracts enable row level security;
alter table public.reviews enable row level security;
alter table public.audit_logs enable row level security;

create policy profiles_own on public.profiles for all using (id = auth.uid() or public.is_admin()) with check (id = auth.uid() or public.is_admin());
create policy roles_read_own on public.user_roles for select using (user_id = auth.uid() or public.is_admin());
create policy roles_admin_write on public.user_roles for all using (public.is_admin()) with check (public.is_admin());
-- NIC rows: owner can read own (masked fields only via app), writes go through server routes; admin full.
create policy nic_own_read on public.nic_verifications for select using (user_id = auth.uid() or public.is_admin());
create policy nic_admin_write on public.nic_verifications for all using (public.is_admin()) with check (public.is_admin());
create policy cities_public on public.cities for select using (true);
create policy categories_public on public.categories for select using (true);
create policy vendors_public_approved on public.vendors for select using (status='approved' or owner_id = auth.uid() or public.is_admin());
create policy vendors_owner_write on public.vendors for all
  using (owner_id = auth.uid() or public.is_admin())
  with check ((owner_id = auth.uid() and public.is_nic_verified()) or public.is_admin());
create policy packages_public on public.vendor_packages for select using (
  exists(select 1 from public.vendors v where v.id=vendor_id and (v.status='approved' or v.owner_id=auth.uid())) or public.is_admin());
create policy packages_owner_write on public.vendor_packages for all using (
  exists(select 1 from public.vendors v where v.id=vendor_id and v.owner_id=auth.uid()) or public.is_admin())
  with check (exists(select 1 from public.vendors v where v.id=vendor_id and v.owner_id=auth.uid()) or public.is_admin());
create policy images_public on public.vendor_images for select using (true);
create policy images_owner_write on public.vendor_images for all using (
  exists(select 1 from public.vendors v where v.id=vendor_id and v.owner_id=auth.uid()) or public.is_admin())
  with check (exists(select 1 from public.vendors v where v.id=vendor_id and v.owner_id=auth.uid()) or public.is_admin());
create policy availability_public on public.availability_blocks for select using (true);
create policy availability_owner_write on public.availability_blocks for all using (
  exists(select 1 from public.vendors v where v.id=vendor_id and v.owner_id=auth.uid()) or public.is_admin())
  with check (exists(select 1 from public.vendors v where v.id=vendor_id and v.owner_id=auth.uid()) or public.is_admin());
create policy bookings_parties on public.bookings for select using (
  customer_id = auth.uid() or public.is_admin() or
  exists(select 1 from public.vendors v where v.id=vendor_id and v.owner_id=auth.uid()));
create policy bookings_customer_create on public.bookings for insert
  with check (customer_id = auth.uid() and public.is_nic_verified());
create policy bookings_update_parties on public.bookings for update using (
  customer_id = auth.uid() or public.is_admin() or
  exists(select 1 from public.vendors v where v.id=vendor_id and v.owner_id=auth.uid()));
create policy payments_parties on public.payments for select using (
  public.is_admin() or exists(select 1 from public.bookings b where b.id=booking_id and b.customer_id=auth.uid()));
create policy contracts_parties on public.contracts for select using (
  public.is_admin() or exists(select 1 from public.bookings b where b.id=booking_id and b.customer_id=auth.uid()));
create policy reviews_public on public.reviews for select using (true);
create policy reviews_customer_create on public.reviews for insert with check (customer_id = auth.uid());
create policy audit_admin_read on public.audit_logs for select using (public.is_admin());

-- Seed reference data
insert into public.cities(name, slug) values
 ('Hyderabad','hyderabad'),('Sukkur','sukkur'),('Larkana','larkana'),
 ('Nawabshah','nawabshah'),('Mirpurkhas','mirpurkhas')
on conflict (slug) do nothing;
insert into public.categories(name, slug, sort_order) values
 ('Halls & Marquees','halls-marquees',1),('Photographers','photographers',2),
 ('Makeup Artists','makeup-artists',3),('Decorators','decorators',4),
 ('Caterers','caterers',5),('Mehndi Artists','mehndi-artists',6)
on conflict (slug) do nothing;

-- Private NIC storage bucket (run once; safe if exists)
insert into storage.buckets(id, name, public) values ('nic-documents','nic-documents', false)
on conflict (id) do nothing;
-- Storage policies: user can upload/read only own folder {user_id}/... ; admin read via service role in server routes.
create policy nic_storage_own_insert on storage.objects for insert to authenticated
  with check (bucket_id='nic-documents' and (storage.foldername(name))[1] = auth.uid()::text);
create policy nic_storage_own_select on storage.objects for select to authenticated
  using (bucket_id='nic-documents' and (storage.foldername(name))[1] = auth.uid()::text);
create policy nic_storage_own_update on storage.objects for update to authenticated
  using (bucket_id='nic-documents' and (storage.foldername(name))[1] = auth.uid()::text);
