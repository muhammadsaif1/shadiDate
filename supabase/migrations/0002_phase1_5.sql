-- Phase 1.5: server-trusted OCR extractions, vendor contact fields, queue indexes.
-- Run after 0001_init.sql.

-- Server-side record of each OCR extraction. The submit route trusts ONLY the
-- confidence stored here (matched by user + image paths + CNIC hash), never a
-- confidence value sent by the client. No plaintext CNIC is stored.
create table if not exists public.nic_extractions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  front_path text not null,
  back_path text not null,
  cnic_hash text,                  -- SHA-256 of extracted 13 digits, or null
  confidence numeric(4,3) not null default 0,
  provider text not null default 'stub',
  warnings jsonb not null default '[]'::jsonb,
  expires_at timestamptz not null default (now() + interval '30 minutes'),
  created_at timestamptz not null default now()
);
alter table public.nic_extractions enable row level security;
-- No client policies: only server routes (service role) read/write extractions.
create index if not exists nic_extractions_user_idx on public.nic_extractions(user_id, created_at desc);

-- Vendor contact (revealed to families only after token payment — enforce in app/API).
alter table public.vendors add column if not exists contact_phone text;
alter table public.vendors add column if not exists whatsapp text;

-- Queue / desk indexes
create index if not exists nic_pending_queue_idx
  on public.nic_verifications(status, ocr_confidence) where status = 'pending';
create index if not exists nic_retention_idx
  on public.nic_verifications(image_delete_after) where images_deleted_at is null;
create index if not exists vendors_owner_idx on public.vendors(owner_id);
create index if not exists vendors_status_idx on public.vendors(status);
create index if not exists availability_vendor_idx on public.availability_blocks(vendor_id, blocked_date);
create index if not exists packages_vendor_idx on public.vendor_packages(vendor_id);
