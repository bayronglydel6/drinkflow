alter table stores
  add column if not exists latitude double precision,
  add column if not exists longitude double precision,
  add column if not exists active boolean not null default true;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'stores_coordinates_pair_and_range'
      and conrelid = 'stores'::regclass
  ) then
    alter table stores
      add constraint stores_coordinates_pair_and_range
      check (
        (latitude is null and longitude is null)
        or (
          latitude is not null
          and longitude is not null
          and latitude between -90 and 90
          and longitude between -180 and 180
        )
      );
  end if;
end;
$$;
