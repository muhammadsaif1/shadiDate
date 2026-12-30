-- Phase 3: planner, booking lifecycle, notifications/outbox, disputes.
-- Run after 0001, 0002, 0003. Writes to bookings/notifications/outbox remain
-- server-route only (service role); clients get read-own + planner own-CRUD.

-- ---------- Booking lifecycle columns ----------
alter table public.bookings add column if not exists hold_expires_at timestamptz;
alter table public.bookings add column if not exists cancelled_at timestamptz;
alter table public.bookings add column if not exists cancelled_by text
  check (cancelled_by is null or cancelled_by in ('customer','vendor','admin','system'));
alter table public.bookings add column if not exists cancel_reason text;
alter table public.bookings add column if not exists refund_pkr int not null default 0 check (refund_pkr >= 0);
alter table public.bookings add column if not exists refund_status text not null default 'none'
  check (refund_status in ('none','pending','paid','rejected'));
alter table public.bookings add column if not exists dispute_status text not null default 'none'
  check (dispute_status in ('none','open','resolved'));
alter table public.bookings add column if not exists dispute_reason text;
alter table public.bookings add column if not exists dispute_resolution text;
alter table public.bookings add column if not exists dispute_opened_at timestamptz;
alter table public.bookings add column if not exists dispute_resolved_at timestamptz;
create index if not exists bookings_hold_expiry_idx
  on public.bookings(hold_expires_at) where status in ('enquiry','token_pending');
create index if not exists bookings_dispute_idx
  on public.bookings(dispute_status) where dispute_status = 'open';

-- Default 48h hold for new unpaid bookings.
create or replace function public.set_booking_hold() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.hold_expires_at is null and new.status in ('enquiry','token_pending') then
    new.hold_expires_at := now() + interval '48 hours';
  end if;
  return new;
end $$;
drop trigger if exists bookings_set_hold on public.bookings;
create trigger bookings_set_hold before insert on public.bookings
  for each row execute function public.set_booking_hold();

-- ---------- Booking events (lifecycle audit trail, parties can read) ----------
create table if not exists public.booking_events (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  actor_id uuid, event text not null, note text,
  created_at timestamptz not null default now()
);
alter table public.booking_events enable row level security;
drop policy if exists booking_events_parties_read on public.booking_events;
create policy booking_events_parties_read on public.booking_events for select using (
  public.is_admin() or exists(select 1 from public.bookings b
    where b.id = booking_id and (b.customer_id = auth.uid()
      or exists(select 1 from public.vendors v where v.id = b.vendor_id and v.owner_id = auth.uid()))));
create index if not exists booking_events_booking_idx on public.booking_events(booking_id, created_at);

-- ---------- Planner (checklist / budget / guests), own rows only ----------
create table if not exists public.wedding_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  event_date date, city text, total_budget_pkr int check (total_budget_pkr is null or total_budget_pkr >= 0),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.checklist_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  done boolean not null default false, due_on date, sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create table if not exists public.budget_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null check (char_length(category) between 1 and 60),
  planned_pkr int not null default 0 check (planned_pkr >= 0),
  actual_pkr int not null default 0 check (actual_pkr >= 0),
  booking_id uuid references public.bookings(id) on delete set null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.guest_groups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  invited int not null default 0 check (invited >= 0),
  confirmed int not null default 0 check (confirmed >= 0),
  created_at timestamptz not null default now()
);
alter table public.wedding_plans enable row level security;
alter table public.checklist_items enable row level security;
alter table public.budget_items enable row level security;
alter table public.guest_groups enable row level security;
-- One own-row policy per planner table (admin read for support).
do $$ declare t text; begin
  foreach t in array array['wedding_plans','checklist_items','budget_items','guest_groups'] loop
    execute format('drop policy if exists %I on public.%I', t || '_own', t);
    execute format('create policy %I on public.%I for all using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid() or public.is_admin())', t || '_own', t);
  end loop;
end $$;
create index if not exists checklist_user_idx on public.checklist_items(user_id, sort_order);
create index if not exists budget_user_idx on public.budget_items(user_id);
create index if not exists guests_user_idx on public.guest_groups(user_id);

-- ---------- Notifications centre + message outbox (queued, not sent) ----------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null, title text not null, body text, body_ur text,
  booking_id uuid references public.bookings(id) on delete cascade,
  read_at timestamptz, created_at timestamptz not null default now()
);
alter table public.notifications enable row level security;
drop policy if exists notifications_own_read on public.notifications;
create policy notifications_own_read on public.notifications for select
  using (user_id = auth.uid() or public.is_admin());
-- No client insert/update: server routes create + mark-read (prevents spoofing).
create index if not exists notifications_user_idx on public.notifications(user_id, created_at desc);

create table if not exists public.message_outbox (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  booking_id uuid references public.bookings(id) on delete cascade,
  channel text not null check (channel in ('whatsapp','email')),
  template text not null, body text not null, body_ur text,
  status text not null default 'queued' check (status in ('queued','sent','failed','cancelled')),
  created_at timestamptz not null default now(), sent_at timestamptz
);
alter table public.message_outbox enable row level security;
drop policy if exists outbox_admin_read on public.message_outbox;
create policy outbox_admin_read on public.message_outbox for select using (public.is_admin());
create index if not exists outbox_status_idx on public.message_outbox(status, created_at);
