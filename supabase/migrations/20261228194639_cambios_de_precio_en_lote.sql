-- Cambios de precio en lote (precio base de la web) con historial y deshacer. Solo un admin.
-- Aplicada en Supabase el 2026-12-28 vía MCP.
create table public.price_changes (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  operator_id uuid references public.operators(id),
  note text,
  mode text not null check (mode in ('pct', 'fijo')),
  value numeric not null,
  round_to integer not null default 1 check (round_to >= 1),
  item_count integer not null default 0,
  reverted_at timestamptz,
  reverted_by uuid references public.operators(id)
);
create table public.price_change_items (
  change_id uuid not null references public.price_changes(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  old_price numeric,
  new_price numeric not null,
  primary key (change_id, product_id)
);
create index on public.price_changes (created_at desc);
alter table public.price_changes enable row level security;
alter table public.price_change_items enable row level security;
create policy price_changes_read on public.price_changes for select to authenticated using (true);
create policy price_change_items_read on public.price_change_items for select to authenticated using (true);

-- p_items: [{"product_id": "...", "old_price": 1000, "new_price": 1100}]. Solo cambia los productos cuyo precio
-- sigue siendo el "old_price" (si alguien lo cambió mientras tanto, se saltea y se cuenta).
create or replace function public.apply_price_change(
  p_operator uuid, p_mode text, p_value numeric, p_round integer, p_note text, p_items jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_it jsonb; v_changed int := 0; v_skipped int := 0; v_rows int;
begin
  if not exists (select 1 from public.operators where id = p_operator and role = 'admin' and active) then
    raise exception 'Solo un admin puede cambiar precios en lote';
  end if;
  if p_mode not in ('pct', 'fijo') then raise exception 'Modo de cambio inválido'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'No hay productos para cambiar';
  end if;
  if jsonb_array_length(p_items) > 500 then raise exception 'Máximo 500 productos por vez'; end if;

  insert into public.price_changes (operator_id, note, mode, value, round_to)
  values (p_operator, nullif(btrim(coalesce(p_note, '')), ''), p_mode, p_value, greatest(coalesce(p_round, 1), 1))
  returning id into v_id;

  -- El historial de productos anota quién hizo el cambio.
  perform set_config('app.stock_operator', p_operator::text, true);

  for v_it in select * from jsonb_array_elements(p_items) loop
    if (v_it->>'new_price')::numeric <= 0 then
      v_skipped := v_skipped + 1;
      continue;
    end if;
    update public.products
       set base_price = (v_it->>'new_price')::numeric, updated_by = p_operator
     where id = (v_it->>'product_id')::uuid
       and base_price is not distinct from nullif(v_it->>'old_price', '')::numeric;
    get diagnostics v_rows = row_count;
    if v_rows = 1 then
      insert into public.price_change_items (change_id, product_id, old_price, new_price)
      values (v_id, (v_it->>'product_id')::uuid, nullif(v_it->>'old_price', '')::numeric, (v_it->>'new_price')::numeric);
      v_changed := v_changed + 1;
    else
      v_skipped := v_skipped + 1;
    end if;
  end loop;

  if v_changed = 0 then
    raise exception 'No se cambió ningún precio (cambiaron mientras tanto o son inválidos)';
  end if;
  update public.price_changes set item_count = v_changed where id = v_id;
  return jsonb_build_object('id', v_id, 'changed', v_changed, 'skipped', v_skipped);
end; $$;

-- Deshacer: devuelve el precio anterior solo donde el precio sigue siendo el que puso el cambio.
create or replace function public.revert_price_change(p_operator uuid, p_change uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_ch public.price_changes; v_it record; v_reverted int := 0; v_skipped int := 0; v_rows int;
begin
  if not exists (select 1 from public.operators where id = p_operator and role = 'admin' and active) then
    raise exception 'Solo un admin puede deshacer un cambio de precios';
  end if;
  select * into v_ch from public.price_changes where id = p_change for update;
  if not found then raise exception 'El cambio no existe'; end if;
  if v_ch.reverted_at is not null then raise exception 'Este cambio ya se deshizo'; end if;

  perform set_config('app.stock_operator', p_operator::text, true);
  for v_it in select * from public.price_change_items where change_id = p_change loop
    update public.products set base_price = v_it.old_price, updated_by = p_operator
     where id = v_it.product_id and base_price is not distinct from v_it.new_price;
    get diagnostics v_rows = row_count;
    if v_rows = 1 then v_reverted := v_reverted + 1; else v_skipped := v_skipped + 1; end if;
  end loop;
  update public.price_changes set reverted_at = now(), reverted_by = p_operator where id = p_change;
  return jsonb_build_object('reverted', v_reverted, 'skipped', v_skipped);
end; $$;

revoke execute on function public.apply_price_change(uuid, text, numeric, integer, text, jsonb),
  public.revert_price_change(uuid, uuid) from public, anon;
grant execute on function public.apply_price_change(uuid, text, numeric, integer, text, jsonb),
  public.revert_price_change(uuid, uuid) to authenticated;
