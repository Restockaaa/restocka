-- ReStocka 0002: demand insights and alternative recovery routes.
-- Safe to run more than once.

-- What the seller chose for food that people don't buy in time:
-- null/any = farms or compost, feed = animal-feed farms only, compost = compost only, none = seller handles it.
alter table batches add column if not exists recovery text
  check (recovery is null or recovery in ('any','feed','compost','none'));

-- Buyer-side demand: searches and deals opened. No names or phone numbers, only a buyer id or a
-- random visitor id, the area, and the product. Kept for 28 days.
create table if not exists demand_signals (
  id           text primary key,
  kind         text not null check (kind in ('search','view')),
  term         text not null,
  category     text,
  batch_id     text,
  supplier_id  text,
  results      int,
  zone         text not null,
  lat          double precision not null,
  lng          double precision not null,
  actor        text not null,
  at           bigint not null
);
create index if not exists demand_signals_at_idx on demand_signals(at);

alter table demand_signals enable row level security;
