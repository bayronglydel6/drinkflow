-- Readable, immutable public reference codes keep UUID primary keys unchanged.
-- Unique sequences prevent duplicate codes during concurrent inserts.

alter table public.stores
  add column if not exists reference_code text;

alter table public.products
  add column if not exists reference_code text;

alter table public.orders
  add column if not exists reference_code text;

create sequence if not exists public.drinkflow_store_reference_seq;
create sequence if not exists public.drinkflow_product_reference_seq;
create sequence if not exists public.drinkflow_order_reference_seq;

with numbered as (
  select id, 'STR-' || lpad(row_number() over (order by created_at, id)::text, 4, '0') as code
  from public.stores
)
update public.stores s
set reference_code = numbered.code
from numbered
where s.id = numbered.id
  and (s.reference_code is null or btrim(s.reference_code) = '');

with numbered as (
  select id, 'PRD-' || lpad(row_number() over (order by created_at, id)::text, 4, '0') as code
  from public.products
)
update public.products p
set reference_code = numbered.code
from numbered
where p.id = numbered.id
  and (p.reference_code is null or btrim(p.reference_code) = '');

with numbered as (
  select id, 'ORD-' || lpad(row_number() over (order by created_at, id)::text, 4, '0') as code
  from public.orders
)
update public.orders o
set reference_code = numbered.code
from numbered
where o.id = numbered.id
  and (o.reference_code is null or btrim(o.reference_code) = '');

alter table public.stores
  alter column reference_code set not null;
alter table public.products
  alter column reference_code set not null;
alter table public.orders
  alter column reference_code set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'stores_reference_code_key' and conrelid = 'public.stores'::regclass
  ) then
    alter table public.stores add constraint stores_reference_code_key unique (reference_code);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'products_reference_code_key' and conrelid = 'public.products'::regclass
  ) then
    alter table public.products add constraint products_reference_code_key unique (reference_code);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'orders_reference_code_key' and conrelid = 'public.orders'::regclass
  ) then
    alter table public.orders add constraint orders_reference_code_key unique (reference_code);
  end if;
end;
$$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'stores_reference_code_format' and conrelid = 'public.stores'::regclass
  ) then
    alter table public.stores add constraint stores_reference_code_format
      check (reference_code ~ '^STR-[0-9]{4,}$');
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'products_reference_code_format' and conrelid = 'public.products'::regclass
  ) then
    alter table public.products add constraint products_reference_code_format
      check (reference_code ~ '^PRD-[0-9]{4,}$');
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'orders_reference_code_format' and conrelid = 'public.orders'::regclass
  ) then
    alter table public.orders add constraint orders_reference_code_format
      check (reference_code ~ '^ORD-[0-9]{4,}$');
  end if;
end;
$$;

create or replace function public.drinkflow_store_reference_code()
returns trigger
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' and new.reference_code is distinct from old.reference_code then
    raise exception 'Reference codes are immutable';
  end if;
  if new.reference_code is null or btrim(new.reference_code) = '' then
    new.reference_code := 'STR-' || lpad(nextval('public.drinkflow_store_reference_seq')::text, 4, '0');
  end if;
  return new;
end;
$$;

create or replace function public.drinkflow_product_reference_code()
returns trigger
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' and new.reference_code is distinct from old.reference_code then
    raise exception 'Reference codes are immutable';
  end if;
  if new.reference_code is null or btrim(new.reference_code) = '' then
    new.reference_code := 'PRD-' || lpad(nextval('public.drinkflow_product_reference_seq')::text, 4, '0');
  end if;
  return new;
end;
$$;

create or replace function public.drinkflow_order_reference_code()
returns trigger
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' and new.reference_code is distinct from old.reference_code then
    raise exception 'Reference codes are immutable';
  end if;
  if new.reference_code is null or btrim(new.reference_code) = '' then
    new.reference_code := 'ORD-' || lpad(nextval('public.drinkflow_order_reference_seq')::text, 4, '0');
  end if;
  return new;
end;
$$;

drop trigger if exists drinkflow_store_reference_code on public.stores;
create trigger drinkflow_store_reference_code
before insert or update on public.stores
for each row execute function public.drinkflow_store_reference_code();

drop trigger if exists drinkflow_product_reference_code on public.products;
create trigger drinkflow_product_reference_code
before insert or update on public.products
for each row execute function public.drinkflow_product_reference_code();

drop trigger if exists drinkflow_order_reference_code on public.orders;
create trigger drinkflow_order_reference_code
before insert or update on public.orders
for each row execute function public.drinkflow_order_reference_code();

select setval(
  'public.drinkflow_store_reference_seq',
  coalesce((select max((regexp_match(reference_code, '[0-9]+$'))[1]::bigint) from public.stores), 0),
  exists(select 1 from public.stores)
);
select setval(
  'public.drinkflow_product_reference_seq',
  coalesce((select max((regexp_match(reference_code, '[0-9]+$'))[1]::bigint) from public.products), 0),
  exists(select 1 from public.products)
);
select setval(
  'public.drinkflow_order_reference_seq',
  coalesce((select max((regexp_match(reference_code, '[0-9]+$'))[1]::bigint) from public.orders), 0),
  exists(select 1 from public.orders)
);
