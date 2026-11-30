-- ReStocka v2 schema (PRD §9). The demo app runs on an in-memory store with the same shape
-- (src/lib/store.ts); apply this to Supabase when moving to the pilot.
create extension if not exists postgis;
create extension if not exists pg_cron;

-- Tenancy: a bakery can also buy; a chain has branches.
create table organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text check (kind in ('bakery','market_trader','supermarket','restaurant','household','vendor','pig_farm','poultry_farm','fish_farm','compost','food_bank')) not null,
  cac_number text,
  verified boolean default false,
  created_at timestamptz default now()
);

create table profiles (
  id uuid primary key references auth.users(id),
  phone text unique,
  email text unique,                 -- optional; phone is the login
  display_name text,
  no_shows int default 0,
  created_at timestamptz default now()
);

create table branches (
  id uuid primary key default gen_random_uuid(),
  org_id uuid references organizations(id) not null,
  name text not null,
  zone text not null,
  location geography(Point, 4326) not null
);
create index on branches using gist (location);

create table memberships (
  profile_id uuid references profiles(id),
  org_id uuid references organizations(id),
  role text check (role in ('owner','branch_manager','cashier','buyer')) not null,
  primary key (profile_id, org_id)
);

create table batches (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references branches(id) not null,
  item text not null,
  category text not null,
  qty numeric not null check (qty > 0),
  qty_remaining numeric not null check (qty_remaining >= 0),
  unit text not null,
  unit_kg_factor numeric not null,
  qty_kg numeric generated always as (qty * unit_kg_factor) stored,
  original_price_ngn numeric not null,
  storage text check (storage in ('ambient','chilled','frozen')) not null,
  condition text check (condition in ('fresh','soft','tier2_only')) default 'fresh',
  contains_meat boolean not null default false,
  cooked_at timestamptz,
  photo_url text,
  listed_at timestamptz default now(),
  pickup_start timestamptz,
  collection_deadline timestamptz not null,
  tier2_offered_at timestamptz,
  -- Only terminal states are stored; time-derived status is computed in batch_status_v.
  terminal_state text check (terminal_state in ('sold_out','expired','withdrawn')),
  source text check (source in ('web','whatsapp','photo')) default 'web'
);

create view batch_status_v as
select b.*,
  case
    when b.terminal_state is not null then b.terminal_state
    when b.collection_deadline <= now() then 'expired'
    when b.condition = 'tier2_only' then 'tier2'
    when b.collection_deadline - now() < interval '6 hours' then 'critical'
    when b.collection_deadline - now() < interval '12 hours' then 'closing'
    else 'fresh'
  end as status
from batches b;

create table reservations (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid references batches(id) not null,
  buyer_id uuid references profiles(id) not null,
  qty numeric not null check (qty > 0),
  unit_price_ngn numeric not null,
  tier smallint check (tier in (1,2)) not null,
  status text check (status in ('pending_payment','paid','collected','released','no_show')) not null,
  pickup_code_hash text not null,          -- never store the plain code
  failed_attempts int default 0,
  hold_expires_at timestamptz not null,
  collected_qty numeric,
  created_at timestamptz default now()
);

create table batch_events (
  id bigserial primary key,
  batch_id uuid references batches(id) not null,
  event_type text check (event_type in ('listed','price_changed','reserved','collected','reservation_expired','tier2_offered','expired','donated','binned','fed_to_animals','composted','no_show')) not null,
  qty numeric not null default 0,
  value_ngn numeric,
  actor_id uuid references profiles(id),
  created_at timestamptz default now()
);

create table payments (
  id uuid primary key default gen_random_uuid(),
  reservation_id uuid references reservations(id) not null,
  provider text not null,                  -- 'paystack' | 'flutterwave'
  provider_ref text unique not null,
  amount_ngn numeric not null,
  platform_fee_ngn numeric not null,
  status text check (status in ('pending','paid','refunded','failed')) not null,
  created_at timestamptz default now()
);

create table standing_orders (
  id uuid primary key default gen_random_uuid(),
  buyer_org_id uuid references organizations(id) not null,
  categories text[] not null,
  max_kg_per_week numeric not null,
  max_distance_km numeric default 15,
  accepts_meat boolean default false,
  active boolean default true
);

create table ratings (
  id uuid primary key default gen_random_uuid(),
  reservation_id uuid references reservations(id) not null,
  rater_id uuid references profiles(id) not null,
  score int check (score between 1 and 5),
  comment text,
  created_at timestamptz default now()
);

create table forecasts (
  branch_id uuid references branches(id),
  item_key text,
  forecast_date date,
  predicted_surplus_qty numeric,
  model_version text,
  primary key (branch_id, item_key, forecast_date)
);

-- Atomic reservation: lock the batch row, check, decrement, insert.
create or replace function reserve_batch(p_batch uuid, p_qty numeric, p_code_hash text)
returns uuid language plpgsql security definer as $$
declare r_id uuid; b batches%rowtype;
begin
  select * into b from batches where id = p_batch for update;
  if b.terminal_state is not null or b.collection_deadline <= now() then raise exception 'unavailable'; end if;
  if b.qty_remaining < p_qty then raise exception 'insufficient stock'; end if;
  update batches set qty_remaining = qty_remaining - p_qty where id = p_batch;
  insert into reservations (batch_id, buyer_id, qty, unit_price_ngn, tier, status, pickup_code_hash, hold_expires_at)
  values (p_batch, auth.uid(), p_qty, 0, 1, 'pending_payment', p_code_hash, now() + interval '15 minutes')
  returning id into r_id;
  insert into batch_events (batch_id, event_type, qty, actor_id) values (p_batch, 'reserved', p_qty, auth.uid());
  return r_id;
end $$;

-- Swill rule (PRD §7): meat-containing batches are never offered to pig farms.
create or replace function tier2_eligible(b batches, o standing_orders) returns boolean language sql stable as $$
  select o.active and b.category = any(o.categories)
     and not (b.contains_meat and (not o.accepts_meat or (select kind from organizations where id = o.buyer_org_id) = 'pig_farm'))
$$;

-- Row-level security
alter table batches enable row level security;
alter table reservations enable row level security;
alter table batch_events enable row level security;
alter table payments enable row level security;
alter table standing_orders enable row level security;

create policy "anyone reads live batches" on batches for select using (true);
create policy "members manage their branch batches" on batches for all using (
  exists (select 1 from branches br join memberships m on m.org_id = br.org_id
          where br.id = batches.branch_id and m.profile_id = auth.uid() and m.role <> 'buyer'));
create policy "buyers see own reservations" on reservations for select using (buyer_id = auth.uid());
create policy "sellers see reservations on their batches" on reservations for select using (
  exists (select 1 from batches b join branches br on br.id = b.branch_id join memberships m on m.org_id = br.org_id
          where b.id = reservations.batch_id and m.profile_id = auth.uid()));
create policy "events scoped to org" on batch_events for select using (
  exists (select 1 from batches b join branches br on br.id = b.branch_id join memberships m on m.org_id = br.org_id
          where b.id = batch_events.batch_id and m.profile_id = auth.uid()));
create policy "payments visible to payer" on payments for select using (
  exists (select 1 from reservations r where r.id = payments.reservation_id and r.buyer_id = auth.uid()));

-- Scheduled jobs (every 5 minutes)
select cron.schedule('release-unpaid-holds', '*/5 * * * *', $$
  with released as (
    update reservations set status = 'released'
    where status = 'pending_payment' and hold_expires_at < now() returning batch_id, qty)
  update batches b set qty_remaining = b.qty_remaining + r.qty from released r where b.id = r.batch_id;
$$);
select cron.schedule('expire-batches', '*/5 * * * *', $$
  with exp as (
    update batches set terminal_state = 'expired'
    where terminal_state is null and collection_deadline <= now() returning id, qty_remaining)
  insert into batch_events (batch_id, event_type, qty) select id, 'expired', qty_remaining from exp;
$$);
