-- Gestor MercadoLibre: las ventas de ML con unidades sin stock entran como pedido al taller (canal mercadolibre,
-- ya cobrado, entrega = fecha límite de despacho). Al entregar ese pedido no se registra una segunda venta.
-- Aplicada en Supabase el 2026-11-11 vía MCP.
alter table public.ml_orders add column if not exists order_id uuid references public.orders(id) on delete set null;
create index if not exists ml_orders_order_id_idx on public.ml_orders (order_id);

create or replace function public.ml_register_sale(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_order bigint := (p->>'ml_order_id')::bigint;
  v_sale uuid;
  v_it jsonb;
  v_pos int := 0;
  v_applied boolean := false;
  v_items jsonb := '[]'::jsonb;
  v_desc int;
  v_fab jsonb;
  v_cname text;
  v_customer uuid;
  v_total numeric;
  v_lead int;
  v_due date;
  v_lines text;
  v_work uuid;
begin
  select sale_id into v_sale from public.ml_orders where ml_order_id = v_order;
  if found then return v_sale; end if;

  insert into public.sales (sold_at, channel, method, list_total, discount, amount, note)
  values (coalesce((p->>'sold_at')::timestamptz, now()), 'mercadolibre', 'other',
          (p->>'total')::numeric, 0, (p->>'total')::numeric,
          'ML #' || v_order || coalesce(' · ' || (p->>'buyer_nickname'), ''))
  returning id into v_sale;

  for v_it in select * from jsonb_array_elements(coalesce(p->'items','[]'::jsonb)) loop
    insert into public.sale_items (sale_id, position, product_id, description, quantity, list_unit_price, unit_price)
    values (v_sale, v_pos, nullif(v_it->>'product_id','')::uuid, v_it->>'description',
            (v_it->>'quantity')::int, (v_it->>'unit_price')::numeric, (v_it->>'unit_price')::numeric);
    v_pos := v_pos + 1;
    v_desc := 0;
    if (v_it->>'product_id') is not null and coalesce((v_it->>'descontar_stock')::boolean, true) then
      select least((v_it->>'quantity')::int, greatest(stock_quantity, 0)) into v_desc
        from public.products where id = (v_it->>'product_id')::uuid for update;
      v_desc := coalesce(v_desc, 0);
      if v_desc > 0 then
        perform set_config('app.stock_kind', 'sale', true);
        perform set_config('app.stock_note', 'Venta ML #' || v_order, true);
        update public.products set stock_quantity = stock_quantity - v_desc
         where id = (v_it->>'product_id')::uuid;
        v_applied := true;
      end if;
    end if;
    v_items := v_items || (v_it || jsonb_build_object('stock_descontado', v_desc));
  end loop;

  insert into public.sale_log (sale_id, kind, reason, after)
  values (v_sale, 'created', 'Venta MercadoLibre (gestor)', p || jsonb_build_object('items', v_items));

  -- Lo vendido sin stock se fabrica: pedido al taller con solo esas unidades.
  select coalesce(jsonb_agg(e || jsonb_build_object('faltan',
           (e->>'quantity')::int - coalesce((e->>'stock_descontado')::int, 0))), '[]'::jsonb)
    into v_fab
    from jsonb_array_elements(v_items) e
   where (e->>'quantity')::int - coalesce((e->>'stock_descontado')::int, 0) > 0;

  if jsonb_array_length(v_fab) > 0 then
    v_cname := 'ML · ' || coalesce(nullif(p->>'buyer_nickname', ''), 'comprador');
    select id into v_customer from public.customers where name = v_cname order by created_at limit 1;
    if v_customer is null then
      insert into public.customers (name) values (v_cname) returning id into v_customer;
    end if;
    select sum((e->>'faltan')::int * coalesce((e->>'unit_price')::numeric, 0)),
           string_agg((e->>'faltan') || ' × ' || (e->>'description'), E'\n')
      into v_total, v_lines from jsonb_array_elements(v_fab) e;
    select coalesce(max(nullif(f.lead_days, 0)), 3) into v_lead
      from public.shop_family_products fp join public.shop_families f on f.id = fp.family_id
     where fp.product_id in (select nullif(e->>'product_id','')::uuid from jsonb_array_elements(v_fab) e);
    v_due := coalesce(((p->>'handling_limit')::timestamptz at time zone 'America/Argentina/Cordoba')::date,
                      current_date + coalesce(v_lead, 3));
    insert into public.orders (customer_id, product_type, due_date, status, total_amount, deposit,
      pending_balance, payment_method, origin_channel, title, description, observations)
    values (v_customer, 'other', v_due, 'new', coalesce(v_total, 0), coalesce(v_total, 0), 0,
      'mercadopago', 'mercadolibre', 'MercadoLibre · ' || coalesce(nullif(p->>'buyer_nickname',''), 'venta'),
      v_lines,
      'Venta de MercadoLibre #' || v_order || ', ya cobrada. Fabricar y despachar por Mercado Envíos'
        || case when p->>'handling_limit' is null then '.' else ' antes de la fecha de entrega.' end)
    returning id into v_work;
    v_pos := 0;
    for v_it in select * from jsonb_array_elements(v_fab) loop
      insert into public.order_items (order_id, product_type, description, quantity, unit_price, line_total, position, product_id)
      values (v_work, 'other', v_it->>'description', (v_it->>'faltan')::int, (v_it->>'unit_price')::numeric,
              (v_it->>'faltan')::int * coalesce((v_it->>'unit_price')::numeric, 0), v_pos, nullif(v_it->>'product_id','')::uuid);
      v_pos := v_pos + 1;
    end loop;
  end if;

  insert into public.ml_orders (ml_order_id, pack_id, sale_id, order_id, status, buyer_id, buyer_nickname, shipping_id,
                                handling_limit, items, stock_applied)
  values (v_order, nullif(p->>'pack_id','')::bigint, v_sale, v_work, p->>'status', nullif(p->>'buyer_id','')::bigint,
          p->>'buyer_nickname', nullif(p->>'shipping_id','')::bigint, (p->>'handling_limit')::timestamptz, v_items, v_applied);
  return v_sale;
end; $$;

create or replace function public.ml_void_sale(p_order bigint, p_reason text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  r public.ml_orders;
  v_it jsonb;
  v_q int;
begin
  select * into r from public.ml_orders where ml_order_id = p_order for update;
  if not found or r.voided then return false; end if;
  if r.sale_id is not null then
    update public.sales set voided_at = now(), void_reason = p_reason where id = r.sale_id;
    insert into public.sale_log (sale_id, kind, reason) values (r.sale_id, 'voided', p_reason);
  end if;
  for v_it in select * from jsonb_array_elements(coalesce(r.items,'[]'::jsonb)) loop
    v_q := coalesce((v_it->>'stock_descontado')::int, 0);
    if v_q > 0 and (v_it->>'product_id') is not null then
      perform set_config('app.stock_kind', 'in', true);
      perform set_config('app.stock_note', 'Venta anulada ML #' || p_order, true);
      update public.products set stock_quantity = stock_quantity + v_q where id = (v_it->>'product_id')::uuid;
    end if;
  end loop;
  -- El pedido del taller se cancela si todavía no se entregó.
  if r.order_id is not null then
    update public.orders set status = 'cancelled',
      observations = coalesce(observations, '') || E'\nCancelada en MercadoLibre.'
     where id = r.order_id and status not in ('delivered', 'cancelled');
  end if;
  update public.ml_orders set voided = true, status = 'cancelled' where ml_order_id = p_order;
  return true;
end; $$;

-- La venta de ML ya está en el libro: al entregar el pedido no se registra otra.
create or replace function public.orders_record_sale_on_delivery() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if new.status = 'delivered' and old.status is distinct from 'delivered'
     and not exists (select 1 from public.ml_orders m where m.order_id = new.id) then
    perform public.record_order_sale(new.id, null);
  end if;
  return new;
end; $$;

revoke all on function public.ml_register_sale(jsonb) from public, anon, authenticated;
revoke all on function public.ml_void_sale(bigint, text) from public, anon, authenticated;
grant execute on function public.ml_register_sale(jsonb) to service_role;
grant execute on function public.ml_void_sale(bigint, text) to service_role;
