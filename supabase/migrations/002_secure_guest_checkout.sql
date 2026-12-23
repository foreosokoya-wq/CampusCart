-- CampusCart secure guest checkout migration
-- Run manually in Supabase SQL Editor. This file does not execute automatically.

create extension if not exists pgcrypto with schema extensions;

create or replace function public.place_order(
  p_store_id uuid,
  p_customer_name text,
  p_customer_phone text,
  p_items jsonb
)
returns table (
  order_id uuid,
  order_reference text,
  tracking_token text,
  total_naira numeric
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_customer_name text := btrim(p_customer_name);
  v_customer_phone text := btrim(p_customer_phone);
  v_item_count integer;
  v_order_id uuid;
  v_order_reference text;
  v_tracking_token text;
  v_tracking_hash text;
  v_total numeric(12,2) := 0;
  v_product record;
  v_quantity integer;
begin
  if p_store_id is null then raise exception 'Store is required'; end if;
  if v_customer_name = '' or char_length(v_customer_name) > 100 then raise exception 'Valid customer name is required'; end if;
  if v_customer_phone = '' or char_length(v_customer_phone) > 30 then raise exception 'Valid customer phone number is required'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then raise exception 'Cart items are required'; end if;

  select count(*) into v_item_count from jsonb_array_elements(p_items);
  if v_item_count = 0 or v_item_count > 20 then raise exception 'Cart must contain between 1 and 20 items'; end if;

  if exists (
    select 1
    from jsonb_array_elements(p_items) item
    where not (item.value ? 'product_id')
       or not (item.value ? 'quantity')
       or (item.value->>'product_id') is null
       or (item.value->>'quantity') !~ '^[1-9][0-9]*$'
       or (item.value->>'quantity')::integer > 100
  ) then raise exception 'Cart contains invalid product or quantity values'; end if;

  if exists (
    select 1
    from (
      select (item.value->>'product_id')::uuid as product_id
      from jsonb_array_elements(p_items) item
      group by (item.value->>'product_id')::uuid
      having count(*) > 1
    ) duplicates
  ) then raise exception 'Duplicate products are not allowed'; end if;

  if not exists (
    select 1 from public.stores where id = p_store_id and is_active = true
  ) then raise exception 'Store is unavailable'; end if;

  for v_product in
    select p.*
    from public.products p
    where p.store_id = p_store_id
      and p.id in (
        select (item.value->>'product_id')::uuid
        from jsonb_array_elements(p_items) item
      )
      and p.is_active = true
    order by p.id
    for update
  loop
    select (item.value->>'quantity')::integer
    into v_quantity
    from jsonb_array_elements(p_items) item
    where (item.value->>'product_id')::uuid = v_product.id;

    if v_quantity is null or v_quantity > v_product.stock_quantity then
      raise exception 'Insufficient stock for product %', v_product.name;
    end if;

    v_total := v_total + (v_product.price_naira * v_quantity);
  end loop;

  if (
    select count(*)
    from jsonb_array_elements(p_items) item
    where (item.value->>'product_id')::uuid in (
      select p.id from public.products p
      where p.store_id = p_store_id and p.is_active = true
    )
  ) <> v_item_count then
    raise exception 'One or more products are unavailable';
  end if;

  v_order_id := extensions.gen_random_uuid();
  v_tracking_token := encode(extensions.gen_random_bytes(32), 'hex');
  v_tracking_hash := encode(extensions.digest(v_tracking_token, 'sha256'), 'hex');

  loop
    v_order_reference := 'CC-' || upper(substr(replace(extensions.gen_random_uuid()::text, '-', ''), 1, 8));
    begin
      insert into public.orders (
        id, store_id, customer_id, customer_name, customer_phone,
        order_reference, tracking_token_hash, status, total_naira
      ) values (
        v_order_id, p_store_id, null, v_customer_name, v_customer_phone,
        v_order_reference, v_tracking_hash, 'pending', v_total
      );
      exit;
    exception when unique_violation then
      -- Retry a rare generated-reference collision.
    end;
  end loop;

  for v_product in
    select p.*
    from public.products p
    where p.store_id = p_store_id
      and p.id in (
        select (item.value->>'product_id')::uuid
        from jsonb_array_elements(p_items) item
      )
    order by p.id
  loop
    select (item.value->>'quantity')::integer
    into v_quantity
    from jsonb_array_elements(p_items) item
    where (item.value->>'product_id')::uuid = v_product.id;

    insert into public.order_items (
      order_id, product_id, product_name, quantity, unit_price_naira
    ) values (
      v_order_id, v_product.id, v_product.name, v_quantity, v_product.price_naira
    );

    update public.products
    set stock_quantity = stock_quantity - v_quantity,
        updated_at = now()
    where id = v_product.id;
  end loop;

  return query select v_order_id, v_order_reference, v_tracking_token, v_total;
end;
$$;

revoke all on function public.place_order(uuid, text, text, jsonb) from public;
grant execute on function public.place_order(uuid, text, text, jsonb) to anon, authenticated;

-- SECURITY DEFINER functions execute with the function owner's privileges.
-- In Supabase SQL Editor, this function is normally owned by postgres.
-- Keep RLS enabled and restrict direct API privileges explicitly.
revoke all on table public.orders from public, anon;
revoke all on table public.order_items from public, anon;
revoke insert, update, delete on table public.orders from authenticated;
revoke insert, update, delete on table public.order_items from authenticated;
grant select on table public.orders to authenticated;
grant select on table public.order_items to authenticated;
