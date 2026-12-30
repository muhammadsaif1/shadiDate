-- Phase 5 (workstream B): customer<->vendor chat with TEMPORARY photos,
-- structured disputes with evidence, plus missing lookup indexes.
-- Additive + idempotent-ish (if not exists / drop policy if exists).
-- No genuine data is deleted anywhere in this migration.
--
-- TEMP-PHOTO PRIVACY MODEL (read before touching storage policies):
-- * Chat photos live ONLY in the private bucket "chat-temp", addressed by
--   chat_messages.temp_photo_path (a path, never a URL). No permanent or
--   public URL is ever stored; the API mints a 5-minute signed URL per
--   request after a participant check.
-- * A photo file + its path are deleted/nulled when (a) 24h pass
--   (expires_at, swept by /api/cron/chat-cleanup and lazily on read), or
--   (b) the conversation is closed (immediate, in the close route).
-- * Limitation: deletion removes the server copy and future access. It
--   cannot recall a screenshot/download a participant already took, and a
--   signed URL already handed out stays valid until its 5 minutes lapse.
-- * Buckets "chat-temp" and "dispute-evidence" intentionally have NO
--   client storage policies: participant checks need a join from the path
--   prefix to conversations/disputes, which storage policies cannot do
--   safely. All reads/writes go through server routes using the
--   service-role client after auth + participant checks. Do not add
--   permissive storage policies to these buckets.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- chat
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users(id) on delete cascade,
  vendor_id uuid not null references public.vendors(id) on delete cascade,
  vendor_owner_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'open' check (status in ('open','closed')),
  last_message_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (customer_id, vendor_id),
  check (customer_id <> vendor_owner_id)
);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null default '' check (char_length(body) <= 2000),
  kind text not null default 'text' check (kind in ('text','photo')),
  -- Path inside private bucket "chat-temp" ONLY (never a URL). Nulled when
  -- the file is deleted on expiry/conversation close.
  temp_photo_path text,
  expires_at timestamptz,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  check (kind = 'photo' or temp_photo_path is null)
);

create index if not exists chat_messages_conv_created_idx
  on public.chat_messages(conversation_id, created_at);
create index if not exists chat_messages_unread_idx
  on public.chat_messages(conversation_id, sender_id) where read_at is null;
create index if not exists chat_messages_photo_expiry_idx
  on public.chat_messages(expires_at) where temp_photo_path is not null;
create index if not exists conversations_customer_idx
  on public.conversations(customer_id, last_message_at desc nulls last);
create index if not exists conversations_vendor_owner_idx
  on public.conversations(vendor_owner_id, last_message_at desc nulls last);

-- ------------------------------------------------------------- disputes
create table if not exists public.disputes (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  opened_by uuid not null references auth.users(id) on delete cascade,
  vendor_id uuid not null references public.vendors(id) on delete cascade,
  subject text not null check (char_length(subject) between 3 and 160),
  category text not null check (category in
    ('service_not_provided','quality','payment','cancellation','other')),
  description text not null check (char_length(description) between 10 and 4000),
  status text not null default 'open'
    check (status in ('open','under_review','resolved','rejected')),
  admin_response text check (admin_response is null or char_length(admin_response) <= 4000),
  resolution text check (resolution is null or char_length(resolution) <= 4000),
  -- Paths inside private bucket "dispute-evidence" ONLY (never URLs).
  evidence_paths text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz
);
-- One live dispute per booking (API checks too; this is the race backstop).
create unique index if not exists disputes_one_open_per_booking_idx
  on public.disputes(booking_id) where status in ('open','under_review');
create index if not exists disputes_booking_idx on public.disputes(booking_id);
create index if not exists disputes_status_idx on public.disputes(status, created_at desc);
create index if not exists disputes_opened_by_idx on public.disputes(opened_by, created_at desc);
create index if not exists disputes_vendor_idx on public.disputes(vendor_id, created_at desc);

create table if not exists public.dispute_messages (
  id uuid primary key default gen_random_uuid(),
  dispute_id uuid not null references public.disputes(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists dispute_messages_dispute_idx
  on public.dispute_messages(dispute_id, created_at);

-- bookings.dispute_* (migration 0004) stays as a denormalised projection,
-- kept in sync by the disputes API — no trigger, so sync rules live in one
-- tested place (bookingDisputeStatus in src/lib/chat-logic.mjs).

-- ------------------------------------------------- party-check helpers
-- security definer so RLS policies can join without recursive policy checks.
create or replace function public.is_conversation_participant(conv_id uuid)
returns boolean language sql stable security definer set search_path = public as
$$ select exists(select 1 from public.conversations c
   where c.id = conv_id and (c.customer_id = auth.uid() or c.vendor_owner_id = auth.uid())) $$;

create or replace function public.is_dispute_party(d_id uuid)
returns boolean language sql stable security definer set search_path = public as
$$ select exists(select 1 from public.disputes d
     join public.bookings b on b.id = d.booking_id
     join public.vendors v on v.id = d.vendor_id
   where d.id = d_id
     and (d.opened_by = auth.uid() or b.customer_id = auth.uid() or v.owner_id = auth.uid())) $$;

-- ------------------------------------------------------------------ RLS
-- Server routes use the service role after their own checks; these
-- policies protect any direct client (anon/authenticated) access.
alter table public.conversations enable row level security;
alter table public.chat_messages enable row level security;
alter table public.disputes enable row level security;
alter table public.dispute_messages enable row level security;

drop policy if exists conversations_participants_read on public.conversations;
create policy conversations_participants_read on public.conversations for select
  using (customer_id = auth.uid() or vendor_owner_id = auth.uid() or public.is_admin());
drop policy if exists conversations_customer_create on public.conversations;
create policy conversations_customer_create on public.conversations for insert
  with check (customer_id = auth.uid() and customer_id <> vendor_owner_id
    and exists(select 1 from public.vendors v
      where v.id = vendor_id and v.owner_id = vendor_owner_id and v.status = 'approved'));
drop policy if exists conversations_participants_update on public.conversations;
create policy conversations_participants_update on public.conversations for update
  using (customer_id = auth.uid() or vendor_owner_id = auth.uid())
  with check (customer_id = auth.uid() or vendor_owner_id = auth.uid());
-- no delete policy: conversations are closed, not deleted, by clients.

drop policy if exists chat_messages_participants_read on public.chat_messages;
create policy chat_messages_participants_read on public.chat_messages for select
  using (public.is_conversation_participant(conversation_id) or public.is_admin());
drop policy if exists chat_messages_participant_send on public.chat_messages;
create policy chat_messages_participant_send on public.chat_messages for insert
  with check (sender_id = auth.uid()
    and public.is_conversation_participant(conversation_id)
    -- Direct clients may only send text; photo rows (with storage paths)
    -- are created by the server route after upload + sniffing.
    and kind = 'text' and temp_photo_path is null);
drop policy if exists chat_messages_participants_update on public.chat_messages;
create policy chat_messages_participants_update on public.chat_messages for update
  using (public.is_conversation_participant(conversation_id))
  with check (public.is_conversation_participant(conversation_id));
-- no delete policy for clients.

drop policy if exists disputes_parties_read on public.disputes;
create policy disputes_parties_read on public.disputes for select
  using (public.is_dispute_party(id) or public.is_admin());
drop policy if exists disputes_party_create on public.disputes;
create policy disputes_party_create on public.disputes for insert
  with check (opened_by = auth.uid() and status = 'open'
    and exists(select 1 from public.bookings b
      join public.vendors v on v.id = b.vendor_id
      where b.id = booking_id and b.vendor_id = vendor_id
        and (b.customer_id = auth.uid() or v.owner_id = auth.uid())));
drop policy if exists disputes_admin_update on public.disputes;
create policy disputes_admin_update on public.disputes for update
  using (public.is_admin()) with check (public.is_admin());
-- parties reply/attach evidence via server routes; no client update/delete.

drop policy if exists dispute_messages_parties_read on public.dispute_messages;
create policy dispute_messages_parties_read on public.dispute_messages for select
  using (public.is_dispute_party(dispute_id) or public.is_admin());
drop policy if exists dispute_messages_party_send on public.dispute_messages;
create policy dispute_messages_party_send on public.dispute_messages for insert
  with check (sender_id = auth.uid() and is_admin = false
    and public.is_dispute_party(dispute_id));

-- -------------------------------------------------------------- storage
-- Private buckets, service-role only (see privacy model at top): NO
-- storage.objects policies are created for these buckets on purpose, so
-- anon/authenticated clients get nothing directly; signed URLs (5 min)
-- are minted server-side after participant checks.
insert into storage.buckets(id, name, public) values ('chat-temp','chat-temp', false)
  on conflict (id) do update set public = false;
insert into storage.buckets(id, name, public) values ('dispute-evidence','dispute-evidence', false)
  on conflict (id) do update set public = false;

-- ------------------------------------------------------- missing indexes
create index if not exists bookings_customer_created_idx
  on public.bookings(customer_id, created_at desc);
create index if not exists vendors_owner_idx on public.vendors(owner_id);
create index if not exists payments_booking_idx on public.payments(booking_id);

-- =====================================================================
-- OPTIONAL demo-data cleanup — COMMENTED OUT on purpose. Review counts
-- first, run manually only when going live. Never auto-run: a vendor row
-- flagged is_demo could still have genuine bookings attached.
--   select count(*) from public.vendors where is_demo;
--   -- delete from public.vendors where is_demo
--   --   and not exists (select 1 from public.bookings b where b.vendor_id = vendors.id);
-- =====================================================================
