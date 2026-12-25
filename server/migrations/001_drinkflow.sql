create extension if not exists "pgcrypto";

create table if not exists stores (
  id uuid primary key default gen_random_uuid(),
  store_name varchar(255) not null,
  address text not null,
  created_at timestamptz not null default now()
);

create table if not exists products (
  id uuid primary key default gen_random_uuid(),
  brand varchar(255) not null,
  product_name varchar(255) not null,
  size varchar(100),
  packaging_type varchar(20) not null check (packaging_type in ('case', 'crate')),
  bottles_per_package integer not null check (bottles_per_package > 0),
  price_per_package numeric(10,2) not null check (price_per_package >= 0),
  stock_quantity integer not null check (stock_quantity >= 0),
  active boolean not null default true,
  image_url text,
  description text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists orders (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references stores(id),
  order_items jsonb not null,
  total_amount numeric(10,2) not null check (total_amount >= 0),
  requested_delivery_date date not null,
  status varchar(30) not null check (status in (
    'Pending','Approved','Preparing','Scheduled','Out for Delivery',
    'Delivered','Rejected','Cancelled'
  )),
  inventory_deducted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function drinkflow_update_order_status(order_id uuid, next_status varchar)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  current_order orders%rowtype;
  item jsonb;
  product_record products%rowtype;
  should_restore boolean := false;
  result jsonb;
begin
  select * into current_order from orders where id = order_id for update;
  if not found then
    raise exception 'Order not found';
  end if;

  if not (
    (current_order.status = 'Pending' and next_status in ('Approved', 'Rejected'))
    or (current_order.status = 'Approved' and next_status in ('Preparing', 'Rejected', 'Cancelled'))
    or (current_order.status = 'Preparing' and next_status in ('Scheduled', 'Cancelled'))
    or (current_order.status = 'Scheduled' and next_status in ('Out for Delivery', 'Cancelled'))
    or (current_order.status = 'Out for Delivery' and next_status in ('Delivered', 'Cancelled'))
  ) then
    raise exception 'Invalid status transition';
  end if;

  if next_status = 'Approved' then
    if current_order.inventory_deducted then
      raise exception 'Inventory has already been deducted';
    end if;
    for item in
      select * from jsonb_array_elements(
        case jsonb_typeof(current_order.order_items)
          when 'object' then current_order.order_items->'items'
          else current_order.order_items
        end
      )
    loop
      select * into product_record
      from products
      where id = (item->>'product_id')::uuid
      for update;
      if not found then
        raise exception 'Product % not found', item->>'product_id';
      end if;
      if product_record.stock_quantity < (item->>'quantity')::integer then
        raise exception 'Insufficient stock';
      end if;
    end loop;

    for item in
      select * from jsonb_array_elements(
        case jsonb_typeof(current_order.order_items)
          when 'object' then current_order.order_items->'items'
          else current_order.order_items
        end
      )
    loop
      update products
      set stock_quantity = stock_quantity - (item->>'quantity')::integer,
          updated_at = now()
      where id = (item->>'product_id')::uuid;
    end loop;
    should_restore := false;
  elsif next_status in ('Rejected', 'Cancelled') and current_order.inventory_deducted then
    for item in
      select * from jsonb_array_elements(
        case jsonb_typeof(current_order.order_items)
          when 'object' then current_order.order_items->'items'
          else current_order.order_items
        end
      )
    loop
      update products
      set stock_quantity = stock_quantity + (item->>'quantity')::integer,
          updated_at = now()
      where id = (item->>'product_id')::uuid;
    end loop;
    should_restore := true;
  end if;

  update orders
  set status = next_status,
      inventory_deducted = case
        when next_status = 'Approved' then true
        when next_status in ('Rejected', 'Cancelled') and should_restore then false
        else inventory_deducted
      end,
      updated_at = now()
  where id = order_id
  returning to_jsonb(orders.*) into result;

  return result;
end;
$$;

revoke create on schema public from public, anon, authenticated;

alter table public.stores enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;

revoke all privileges on table public.stores, public.products, public.orders
  from public, anon, authenticated;
grant select, insert, update, delete
  on table public.stores, public.products, public.orders
  to service_role;

revoke all privileges
  on function public.drinkflow_update_order_status(uuid, varchar)
  from public, anon, authenticated;
grant usage on schema public to service_role;
grant execute
  on function public.drinkflow_update_order_status(uuid, varchar)
  to service_role;
