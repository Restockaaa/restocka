-- ReStocka: tables used by the app (src/lib/persist.ts).
-- Timestamps are epoch milliseconds (bigint) to match the app's clock, including the demo clock.
-- Run once in the Supabase SQL editor, or with: npm run db:migrate

create table if not exists restocka_meta (
  id            smallint primary key default 1 check (id = 1),
  version       bigint  not null default 0,   -- bumped on every write; servers use it to know their copy is stale
  offset_ms     bigint  not null default 0,   -- demo clock offset
  next_event_id bigint  not null default 1,
  log           jsonb   not null default '[]'::jsonb  -- last 60 activity-feed lines
);

-- ---------------------------------------------------------------- accounts

create table if not exists users (
  id          text primary key,
  phone       text not null unique,          -- E.164, +234…
  name        text not null,
  role        text not null check (role in ('seller','buyer','farm','admin')),
  supplier_id text,
  buyer_id    text,
  created_at  bigint not null,
  demo        boolean
);

create table if not exists sessions (
  token_hash  text primary key,              -- sha256 of the cookie token; the token itself is never stored
  user_id     text not null references users(id) on delete cascade,
  created_at  bigint not null,
  expires_at  bigint not null
);
create index if not exists sessions_user_idx on sessions(user_id);

create table if not exists otps (
  phone       text primary key,
  code_hash   text not null,
  expires_at  bigint not null,
  attempts    int not null default 0,
  sent_at     bigint not null
);

-- ---------------------------------------------------------------- marketplace

create table if not exists suppliers (
  id        text primary key,
  name      text not null,
  owner     text not null,
  type      text not null,
  zone      text not null,
  lat       double precision not null,
  lng       double precision not null,
  verified  boolean not null default false,
  rating    double precision not null default 0,
  channel   text not null
);

create table if not exists buyers (
  id        text primary key,
  name      text not null,
  kind      text not null,
  zone      text not null,
  lat       double precision not null,
  lng       double precision not null,
  no_shows  int not null default 0
);

create table if not exists batches (
  id                text primary key,
  supplier_id       text not null references suppliers(id),
  item              text not null,
  category          text not null,
  qty               double precision not null,
  qty_remaining     double precision not null,
  unit              text not null,
  unit_kg           double precision not null,
  original_price    double precision not null,
  listed_at         bigint not null,
  deadline          bigint not null,
  pickup_start      bigint,
  storage           text not null,
  condition         text not null,
  contains_meat     boolean not null,
  cooked_at         bigint,
  photo             text,
  emoji             text not null,
  terminal          text,
  tier2_offered_at  bigint,
  spoilage_logged   text,
  source            text not null
);
create index if not exists batches_supplier_idx on batches(supplier_id);

create table if not exists reservations (
  id               text primary key,
  batch_id         text not null references batches(id) on delete cascade,
  buyer_id         text not null references buyers(id),
  qty              double precision not null,
  unit_price       double precision not null,
  amount           double precision not null,
  platform_fee     double precision not null,
  tier             int not null,
  status           text not null,
  created_at       bigint not null,
  hold_expires_at  bigint not null,
  paid_at          bigint,
  collected_at     bigint,
  collected_qty    double precision,
  pickup_code      text not null,
  payment_ref      text,
  failed_attempts  int not null default 0
);
create index if not exists reservations_buyer_idx on reservations(buyer_id);
create index if not exists reservations_batch_idx on reservations(batch_id);

-- Append-only ledger; every KPI is computed from it.
create table if not exists batch_events (
  id           bigint primary key,
  batch_id     text not null,
  supplier_id  text not null,
  category     text not null,
  type         text not null,
  qty          double precision not null,
  kg           double precision not null,
  value_ngn    double precision not null,
  tier         int not null,
  actor        text,
  at           bigint not null
);
create index if not exists batch_events_supplier_idx on batch_events(supplier_id, at);

create table if not exists standing_orders (
  id               text primary key,
  buyer_id         text not null references buyers(id),
  categories       text[] not null,
  max_kg_per_week  double precision not null,
  max_distance_km  double precision not null,
  accepts_meat     boolean not null,
  active           boolean not null
);

-- Daily production history that the forecast learns from.
create table if not exists production (
  id           text primary key,             -- supplier_id|sku|date
  supplier_id  text not null,
  sku          text not null,
  date         text not null,
  produced     double precision not null,
  surplus      double precision not null,
  unit_cost    double precision not null
);

-- ---------------------------------------------------------------- security
-- The app's server connects as the database owner and enforces access rules itself
-- (src/app/api/action/route.ts). Row-level security is switched ON with no policies, so the
-- public Supabase API keys (anon / authenticated) can read or change nothing in these tables.
alter table restocka_meta   enable row level security;
alter table users           enable row level security;
alter table sessions        enable row level security;
alter table otps            enable row level security;
alter table suppliers       enable row level security;
alter table buyers          enable row level security;
alter table batches         enable row level security;
alter table reservations    enable row level security;
alter table batch_events    enable row level security;
alter table standing_orders enable row level security;
alter table production      enable row level security;
