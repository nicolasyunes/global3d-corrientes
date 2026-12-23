-- Plazos, cupos y máquinas: tamaño y horas por pedido, placas leídas del
-- archivo laminado, impresoras y qué está imprimiendo cada una.

-- ---------------------------------------------------------------------------
-- Pedidos
-- ---------------------------------------------------------------------------
alter table public.orders
  add column print_size text
    check (print_size in ('chico', 'mediano', 'grande', 'muy_grande')),
  add column print_hours numeric(6, 1) check (print_hours > 0),
  add column machine_group text not null default 'multicolor'
    check (machine_group in ('multicolor', 'cama_grande')),
  add column plates_complete boolean not null default true;

-- ---------------------------------------------------------------------------
-- Configuración del taller (una sola fila)
-- ---------------------------------------------------------------------------
create table public.workshop_capacity (
  id boolean primary key default true check (id),
  use_pct integer not null default 55 check (use_pct between 1 and 100),
  target_pct integer not null default 85 check (target_pct between 1 and 100),
  hours_chico numeric(5, 1) not null default 3 check (hours_chico > 0),
  hours_mediano numeric(5, 1) not null default 8 check (hours_mediano > 0),
  hours_grande numeric(5, 1) not null default 20 check (hours_grande > 0),
  hours_muy_grande numeric(5, 1) not null default 45 check (hours_muy_grande > 0),
  -- Horario con gente para sacar piezas. 0 = domingo.
  open_from time not null default '09:00',
  open_to time not null default '21:00',
  open_days smallint[] not null default '{1,2,3,4,5,6}'
    check (open_days <@ '{0,1,2,3,4,5,6}'::smallint[]
           and cardinality(open_days) > 0),
  updated_by uuid references public.operators (id) on delete set null,
  updated_at timestamptz not null default now(),
  check (open_from < open_to)
);
create index workshop_capacity_updated_by_idx
  on public.workshop_capacity (updated_by);
insert into public.workshop_capacity default values;

alter table public.workshop_capacity enable row level security;
create policy workshop_capacity_read
  on public.workshop_capacity for select to authenticated using (true);
revoke all on public.workshop_capacity from anon, authenticated;
grant select on public.workshop_capacity to authenticated;

-- Solo un administrador, con su PIN.
create or replace function public.set_workshop_capacity(
  p_values jsonb,
  p_admin uuid,
  p_admin_pin text
)
returns public.workshop_capacity
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.workshop_capacity;
begin
  if not exists (
    select 1 from public.operators
    where id = p_admin and role = 'admin' and active
      and pin_hash = extensions.crypt(p_admin_pin, pin_hash)
  ) then
    raise exception 'Se necesita un administrador con PIN válido';
  end if;
  update public.workshop_capacity c set
    use_pct = coalesce((p_values ->> 'use_pct')::integer, c.use_pct),
    target_pct = coalesce((p_values ->> 'target_pct')::integer, c.target_pct),
    hours_chico = coalesce((p_values ->> 'hours_chico')::numeric, c.hours_chico),
    hours_mediano = coalesce((p_values ->> 'hours_mediano')::numeric, c.hours_mediano),
    hours_grande = coalesce((p_values ->> 'hours_grande')::numeric, c.hours_grande),
    hours_muy_grande = coalesce((p_values ->> 'hours_muy_grande')::numeric, c.hours_muy_grande),
    open_from = coalesce((p_values ->> 'open_from')::time, c.open_from),
    open_to = coalesce((p_values ->> 'open_to')::time, c.open_to),
    open_days = case when jsonb_typeof(p_values -> 'open_days') = 'array'
      then (select coalesce(array_agg(d::smallint order by d::smallint), '{}')
            from jsonb_array_elements_text(p_values -> 'open_days') d)
      else c.open_days end,
    updated_by = p_admin,
    updated_at = now()
  where c.id
  returning * into v_row;
  return v_row;
end;
$$;

-- ---------------------------------------------------------------------------
-- Placas laminadas de un pedido
-- ---------------------------------------------------------------------------
create table public.order_plates (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  file_name text not null,
  plate_index integer not null default 1 check (plate_index > 0),
  position integer not null default 0,
  copies integer not null default 1 check (copies > 0),
  done_copies integer not null default 0,
  -- Por copia.
  print_seconds integer not null check (print_seconds > 0),
  grams numeric(8, 1) not null default 0 check (grams >= 0),
  printer_model text,
  -- [{type, color, grams, filament_color_id}]
  filaments jsonb not null default '[]'::jsonb
    check (jsonb_typeof(filaments) = 'array'),
  thumbnail_path text,
  created_by uuid references public.operators (id) on delete set null,
  created_at timestamptz not null default now(),
  check (done_copies between 0 and copies)
);
create index order_plates_order_id_idx on public.order_plates (order_id);
create index order_plates_created_by_idx on public.order_plates (created_by);

alter table public.order_plates enable row level security;
create policy order_plates_all
  on public.order_plates for all to authenticated using (true) with check (true);
revoke all on public.order_plates from anon;

-- ---------------------------------------------------------------------------
-- Impresoras
-- ---------------------------------------------------------------------------
create table public.printers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  model text not null,
  machine_group text not null
    check (machine_group in ('multicolor', 'cama_grande')),
  -- En falso no recibe trabajos ni suma capacidad (rota o en mantenimiento).
  active boolean not null default true,
  position integer not null default 0,
  -- Ids de filament_colors puestos en la máquina.
  loaded jsonb not null default '[]'::jsonb
    check (jsonb_typeof(loaded) = 'array'),
  created_at timestamptz not null default now()
);
insert into public.printers (name, model, machine_group, position) values
  ('P1S', 'P1S', 'multicolor', 1),
  ('P2S', 'P2S', 'multicolor', 2),
  ('Snapmaker U1', 'Snapmaker U1', 'multicolor', 3),
  ('A1 · 1', 'A1', 'multicolor', 4),
  ('A1 · 2', 'A1', 'multicolor', 5),
  ('A1 · 3', 'A1', 'multicolor', 6),
  ('Neptune · 1', 'Neptune 4 Max', 'cama_grande', 7),
  ('Neptune · 2', 'Neptune 4 Max', 'cama_grande', 8),
  ('Orange Storm', 'Orange Storm Giga', 'cama_grande', 9);

alter table public.printers enable row level security;
create policy printers_all
  on public.printers for all to authenticated using (true) with check (true);
revoke all on public.printers from anon;

-- ---------------------------------------------------------------------------
-- Trabajos: qué imprime (o imprimió) cada máquina
-- ---------------------------------------------------------------------------
create table public.print_jobs (
  id uuid primary key default gen_random_uuid(),
  printer_id uuid not null references public.printers (id) on delete cascade,
  order_id uuid references public.orders (id) on delete set null,
  plate_id uuid references public.order_plates (id) on delete set null,
  product_id uuid references public.products (id) on delete set null,
  -- Pieza que este trabajo pasó a "Imprimiendo": si falla, vuelve a la cola.
  task_id uuid references public.order_production_tasks (id) on delete set null,
  label text not null,
  -- Unidades de producto para el stock del local.
  quantity integer not null default 1 check (quantity > 0),
  print_seconds integer not null check (print_seconds > 0),
  filaments jsonb not null default '[]'::jsonb,
  started_at timestamptz not null default now(),
  expected_end timestamptz not null,
  ended_at timestamptz,
  result text check (result in ('ok', 'failed', 'cancelled')),
  started_by uuid references public.operators (id) on delete set null,
  ended_by uuid references public.operators (id) on delete set null,
  check ((ended_at is null) = (result is null))
);
create unique index print_jobs_one_running_idx
  on public.print_jobs (printer_id) where ended_at is null;
create index print_jobs_started_idx on public.print_jobs (started_at desc);
create index print_jobs_order_idx on public.print_jobs (order_id);
create index print_jobs_plate_idx on public.print_jobs (plate_id);
create index print_jobs_product_idx on public.print_jobs (product_id);
create index print_jobs_task_idx on public.print_jobs (task_id);
create index print_jobs_started_by_idx on public.print_jobs (started_by);
create index print_jobs_ended_by_idx on public.print_jobs (ended_by);

alter table public.print_jobs enable row level security;
create policy print_jobs_read
  on public.print_jobs for select to authenticated using (true);
-- Se escribe solo por start_print_job y finish_print_job.
revoke all on public.print_jobs from anon, authenticated;
grant select on public.print_jobs to authenticated;

-- "Empezar". Con placa, los datos salen de ella; si no, de los parámetros.
create or replace function public.start_print_job(
  p_printer uuid,
  p_operator uuid,
  p_plate uuid default null,
  p_order uuid default null,
  p_product uuid default null,
  p_label text default null,
  p_seconds integer default null,
  p_quantity integer default 1
)
returns public.print_jobs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.print_jobs;
  v_plate public.order_plates;
  v_order public.orders;
  v_order_id uuid := p_order;
  v_label text := nullif(trim(p_label), '');
  v_seconds integer := p_seconds;
  v_filaments jsonb := '[]'::jsonb;
  v_running integer;
  v_task uuid;
begin
  perform public._require_session(p_operator);
  perform 1 from public.printers where id = p_printer and active for update;
  if not found then
    raise exception 'Esa máquina no está disponible';
  end if;
  if exists (select 1 from public.print_jobs
             where printer_id = p_printer and ended_at is null) then
    raise exception 'Esa máquina ya está imprimiendo';
  end if;

  if p_plate is not null then
    select * into v_plate from public.order_plates where id = p_plate for update;
    if not found then
      raise exception 'No se encontró la placa';
    end if;
    select count(*) into v_running from public.print_jobs
      where plate_id = p_plate and ended_at is null;
    if v_plate.done_copies + v_running >= v_plate.copies then
      raise exception 'Esa placa ya está impresa o en marcha';
    end if;
    v_order_id := v_plate.order_id;
    v_seconds := v_plate.print_seconds;
    v_filaments := v_plate.filaments;
  end if;

  if v_order_id is not null then
    select * into v_order from public.orders where id = v_order_id for update;
    if not found or v_order.status in ('delivered', 'cancelled')
       or v_order.waiting_reason is not null or v_order.web_pending then
      raise exception 'Ese pedido no está para imprimir';
    end if;
    if p_plate is null and exists (
      select 1 from public.print_jobs
      where order_id = v_order_id and plate_id is null and ended_at is null
    ) then
      raise exception 'Ese pedido ya está en una máquina';
    end if;
    v_label := coalesce(v_label, v_order.title, 'Pedido');
  end if;
  if v_label is null or v_seconds is null or v_seconds <= 0 then
    raise exception 'Faltan el nombre o las horas del trabajo';
  end if;

  insert into public.print_jobs
    (printer_id, order_id, plate_id, product_id, label, quantity,
     print_seconds, filaments, expected_end, started_by)
  values (p_printer, v_order_id, p_plate, p_product, v_label,
          coalesce(p_quantity, 1), v_seconds, v_filaments,
          now() + make_interval(secs => v_seconds), p_operator)
  returning * into v_job;

  -- La primera pieza en "Imprimiendo" hace avanzar la etapa del pedido.
  if v_order_id is not null and not exists (
    select 1 from public.order_production_tasks
    where order_id = v_order_id and status <> 'pending'
  ) then
    select id into v_task from public.order_production_tasks
      where order_id = v_order_id order by position, created_at limit 1;
    if v_task is not null then
      update public.order_production_tasks
        set status = 'printing', updated_by = p_operator where id = v_task;
      update public.print_jobs set task_id = v_task
        where id = v_job.id returning * into v_job;
    end if;
  end if;
  return v_job;
end;
$$;

-- "Salió bien", "Falló" o "Cancelar".
create or replace function public.finish_print_job(
  p_job uuid,
  p_result text,
  p_operator uuid
)
returns public.print_jobs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.print_jobs;
  v_complete boolean;
begin
  perform public._require_session(p_operator);
  if p_result is null or p_result not in ('ok', 'failed', 'cancelled') then
    raise exception 'Resultado desconocido';
  end if;
  select * into v_job from public.print_jobs where id = p_job for update;
  if not found then
    raise exception 'No se encontró el trabajo';
  end if;
  if v_job.ended_at is not null then
    raise exception 'Ese trabajo ya se cerró';
  end if;

  update public.print_jobs
    set ended_at = now(), result = p_result, ended_by = p_operator
    where id = p_job
    returning * into v_job;

  if p_result = 'failed' and v_job.order_id is not null then
    insert into public.production_events (order_id, operator_id, kind, label, delta)
    values (v_job.order_id, p_operator, 'failed', v_job.label, 1);
  end if;
  if p_result <> 'ok' then
    if v_job.task_id is not null and not exists (
      select 1 from public.print_jobs
      where order_id = v_job.order_id and ended_at is null
    ) then
      update public.order_production_tasks
        set status = 'pending', updated_by = p_operator
        where id = v_job.task_id and status = 'printing' and quantity_done = 0;
    end if;
    return v_job;
  end if;

  -- El filamento elegido para cada color sale de la bobina abierta.
  update public.filament_colors c
    set open_grams = c.open_grams - round(f.grams)::integer
    from (
      select (e ->> 'filament_color_id')::uuid as id,
             sum((e ->> 'grams')::numeric) as grams
      from jsonb_array_elements(v_job.filaments) e
      where nullif(e ->> 'filament_color_id', '') is not null
      group by 1
    ) f
    where c.id = f.id;

  if v_job.product_id is not null then
    perform public.move_product_stock(
      v_job.product_id, v_job.quantity, p_operator, 'Impreso para el local');
  end if;

  if v_job.plate_id is not null then
    update public.order_plates
      set done_copies = least(copies, done_copies + 1)
      where id = v_job.plate_id;
  end if;

  if v_job.order_id is not null then
    -- Terminado cuando salieron todas las placas, o el pedido entero si no
    -- tiene ninguna cargada.
    if v_job.plate_id is null then
      v_complete := not exists (
        select 1 from public.order_plates where order_id = v_job.order_id);
    else
      select o.plates_complete and not exists (
          select 1 from public.order_plates p
          where p.order_id = o.id and p.done_copies < p.copies)
        into v_complete
        from public.orders o where o.id = v_job.order_id;
    end if;
    if v_complete then
      update public.order_production_tasks
        set status = 'done', updated_by = p_operator
        where order_id = v_job.order_id and status <> 'done';
    end if;
  end if;
  return v_job;
end;
$$;

-- Igual que antes, salvo en pedidos impresos por placa: esos gramos ya los
-- descontó finish_print_job.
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
  if exists (
    select 1 from public.print_jobs j
    where j.order_id = new.order_id and j.result = 'ok'
      and jsonb_array_length(j.filaments) > 0
  ) then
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

revoke execute on function public.set_workshop_capacity(jsonb, uuid, text) from public, anon;
revoke execute on function public.start_print_job(uuid, uuid, uuid, uuid, uuid, text, integer, integer) from public, anon;
revoke execute on function public.finish_print_job(uuid, text, uuid) from public, anon;
revoke execute on function public.consume_printed_filament() from public, anon, authenticated;
grant execute on function public.set_workshop_capacity(jsonb, uuid, text) to authenticated;
grant execute on function public.start_print_job(uuid, uuid, uuid, uuid, uuid, text, integer, integer) to authenticated;
grant execute on function public.finish_print_job(uuid, text, uuid) to authenticated;
