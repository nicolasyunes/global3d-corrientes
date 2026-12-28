-- Proyección de filamento: gramos por pieza (recordados por producto y nombre
-- de pieza) y gramos que quedan en las bobinas abiertas.

-- ---------------------------------------------------------------------------
-- Texto comparable: sin acentos, minúsculas y un solo espacio.
-- ---------------------------------------------------------------------------
create or replace function public.g3d_fold(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(
    btrim(translate(lower(coalesce(p_text, '')), 'áéíóúüàèìòù', 'aeiouuaeiou')),
    '\s+', ' ', 'g'
  );
$$;

-- "Roja" y "rojo" son el mismo filamento. Igual que colorKey() en projection.ts.
create or replace function public.g3d_color_name(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(
    public.g3d_fold(p_text),
    '\m(roj|negr|blanc|amarill|dorad|platead|morad)a\M', '\1o', 'g'
  );
$$;

-- ---------------------------------------------------------------------------
-- Gramos por unidad de cada pieza
-- ---------------------------------------------------------------------------
alter table public.order_production_tasks
  add column grams numeric(8, 1) check (grams > 0);

-- Lo que pesa cada pieza, por producto (el texto del ítem) y nombre de pieza.
create table public.piece_weights (
  item_key text not null,
  label_key text not null,
  grams numeric(8, 1) not null check (grams > 0),
  updated_by uuid references public.operators (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (item_key, label_key)
);
create index piece_weights_updated_by_idx on public.piece_weights (updated_by);

alter table public.piece_weights enable row level security;
create policy piece_weights_read
  on public.piece_weights for select to authenticated using (true);
-- Se escribe solo por set_piece_grams.
revoke all on public.piece_weights from anon, authenticated;
grant select on public.piece_weights to authenticated;

-- Una pieza nueva toma el peso que ya se cargó antes.
create or replace function public.fill_task_grams()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.grams is null then
    select w.grams into new.grams
    from public.piece_weights w
    where w.label_key = public.g3d_fold(new.label)
      and w.item_key = public.g3d_fold(
        (select i.description from public.order_items i where i.id = new.order_item_id)
      );
  end if;
  return new;
end;
$$;

create trigger trg_fill_task_grams
  before insert on public.order_production_tasks
  for each row execute function public.fill_task_grams();

-- Cargar un peso no es avanzar el pedido: sin esto, el recálculo de etapa
-- devolvería a "Nuevo" un pedido puesto "En cola".
create or replace function public.trg_task_recompute_stage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform public.recompute_order_stage(old.order_id);
    return old;
  end if;
  if tg_op = 'UPDATE' and new.grams is distinct from old.grams then
    return new;
  end if;
  perform public.recompute_order_stage(new.order_id);
  return new;
end;
$$;

-- Guarda el peso de una pieza y lo aplica a las iguales que faltan imprimir.
-- p_grams null borra el peso.
create or replace function public.set_piece_grams(
  p_task uuid,
  p_grams numeric,
  p_operator uuid
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item_key text;
  v_label_key text;
  v_count integer;
begin
  -- Pase de operador: solo si la base ya lo tiene.
  if to_regprocedure('public._require_session(uuid)') is not null then
    perform public._require_session(p_operator);
  end if;
  if p_grams is not null and (p_grams <= 0 or p_grams > 100000) then
    raise exception 'El peso tiene que ser mayor que cero';
  end if;

  select public.g3d_fold(i.description), public.g3d_fold(t.label)
    into v_item_key, v_label_key
    from public.order_production_tasks t
    left join public.order_items i on i.id = t.order_item_id
    where t.id = p_task;
  if not found then
    raise exception 'No se encontró la pieza';
  end if;

  if p_grams is null then
    delete from public.piece_weights
      where item_key = v_item_key and label_key = v_label_key;
  else
    insert into public.piece_weights (item_key, label_key, grams, updated_by)
    values (v_item_key, v_label_key, p_grams, p_operator)
    on conflict (item_key, label_key) do update
      set grams = excluded.grams,
          updated_by = excluded.updated_by,
          updated_at = now();
  end if;

  update public.order_production_tasks t
    set grams = p_grams
    where t.id = p_task
      or (
        t.status <> 'done'
        and public.g3d_fold(t.label) = v_label_key
        and public.g3d_fold(
          (select i.description from public.order_items i where i.id = t.order_item_id)
        ) = v_item_key
      );
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Bobinas abiertas
-- ---------------------------------------------------------------------------
-- Puede quedar en negativo si se imprime con una bobina que nunca se anotó; la
-- app lo muestra como 0 y la próxima bobina abierta arranca limpia.
alter table public.filament_colors
  add column open_grams integer not null default 0,
  add column open_checked_at timestamptz;

-- Sacar una bobina "a producción" la deja abierta con 1 kg.
create or replace function public.open_spool_on_use()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind = 'used' and new.delta < 0 then
    update public.filament_colors
      set open_grams = greatest(open_grams, 0) + (-new.delta) * 1000
      where id = new.color_id;
  end if;
  return new;
end;
$$;

create trigger trg_open_spool_on_use
  after insert on public.filament_movements
  for each row execute function public.open_spool_on_use();

-- Cada unidad impresa descuenta sus gramos de la bobina abierta. Con filamento
-- elegido, de ese; con color escrito a mano, del PLA de ese nombre que más
-- tenga abierto.
create or replace function public.consume_printed_filament()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_units integer;
  v_color uuid := new.filament_color_id;
begin
  v_units := new.quantity_done
    - case when tg_op = 'UPDATE' then old.quantity_done else 0 end;
  if v_units = 0 or new.grams is null then
    return new;
  end if;

  if v_color is null then
    select c.id into v_color
    from public.filament_colors c
    join public.filament_lines l on l.id = c.line_id
    where l.material in ('PLA', 'PLA especial')
      -- Un acabado especial solo si el nombre lo dice ("Amarillo Fluo").
      and (
        c.finish not in ('Silk', 'Fluo', 'Clear', 'Wood', 'Traslúcido', 'Multicolor')
        or strpos(public.g3d_fold(c.name), public.g3d_fold(c.finish)) > 0
      )
      and public.g3d_color_name(c.name) = public.g3d_color_name(new.color)
    order by c.open_grams desc, c.stock desc
    limit 1;
  end if;

  if v_color is not null then
    update public.filament_colors
      set open_grams = open_grams - round(v_units * new.grams)::integer
      where id = v_color;
  end if;
  return new;
end;
$$;

create trigger trg_consume_printed_filament
  after insert or update on public.order_production_tasks
  for each row execute function public.consume_printed_filament();

-- Corrección a mano: se pesó la bobina abierta.
alter table public.filament_log drop constraint filament_log_kind_check;
alter table public.filament_log add constraint filament_log_kind_check
  check (kind in ('purchase', 'used', 'sale', 'transfer', 'personal',
                  'adjust', 'sale_void', 'count', 'open_weighed',
                  'color_added', 'color_removed', 'line_added', 'line_removed'));

create or replace function public.set_open_filament(
  p_color uuid,
  p_grams integer,
  p_operator uuid
)
returns public.filament_colors
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.filament_colors;
  v_line text;
begin
  -- Pase de operador: solo si la base ya lo tiene.
  if to_regprocedure('public._require_session(uuid)') is not null then
    perform public._require_session(p_operator);
  end if;
  if p_grams is null or p_grams < 0 or p_grams > 100000 then
    raise exception 'Los gramos tienen que ser 0 o más';
  end if;

  update public.filament_colors
    set open_grams = p_grams, open_checked_at = now()
    where id = p_color
    returning * into v_row;
  if not found then
    raise exception 'No se encontró el color';
  end if;

  select brand || ' ' || name into v_line
    from public.filament_lines where id = v_row.line_id;
  insert into public.filament_log
    (operator_id, kind, line_label, color_label, note)
  values (p_operator, 'open_weighed', v_line, v_row.name,
          'quedan ' || p_grams || ' g abiertos');

  return v_row;
end;
$$;

revoke execute on function public.fill_task_grams() from public, anon, authenticated;
revoke execute on function public.open_spool_on_use() from public, anon, authenticated;
revoke execute on function public.consume_printed_filament() from public, anon, authenticated;
revoke execute on function public.set_piece_grams(uuid, numeric, uuid) from public, anon;
revoke execute on function public.set_open_filament(uuid, integer, uuid) from public, anon;
grant execute on function public.set_piece_grams(uuid, numeric, uuid) to authenticated;
grant execute on function public.set_open_filament(uuid, integer, uuid) to authenticated;
