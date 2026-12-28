-- OBSOLETO: recrea las firmas viejas (una sola caja de efectivo); ya no corre sobre la base actual. Usar cash_method_checks.sql.
-- Verificación de la caja: migración + chequeos en UNA transacción.
-- Termina siempre en error a propósito (rollback): no deja nada escrito.
-- Generado desde supabase/migrations/20261214135401_cash_register.sql.

-- Caja: ingresos unificados, salidas de efectivo y cortes de caja.
-- Las tablas se escriben solo con las funciones de abajo; RLS deja lectura.
-- Spec: docs/superpowers/specs/2026-11-19-caja-design.md

create table public.cash_movements (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default clock_timestamp(),
  kind text not null check (kind in ('expense', 'withdrawal', 'refund')),
  amount numeric(12, 2) not null check (amount > 0),
  reason text not null check (length(trim(reason)) > 0),
  order_id uuid references public.orders (id) on delete set null,
  sale_id uuid references public.sales (id) on delete set null,
  operator_id uuid references public.operators (id) on delete set null,
  voided_at timestamptz,
  voided_by uuid references public.operators (id) on delete set null,
  void_reason text,
  created_at timestamptz not null default now(),
  check ((voided_at is null) = (void_reason is null))
);
create index cash_movements_at_idx on public.cash_movements (at desc);

create table public.cash_counts (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default clock_timestamp(),
  counted numeric(12, 2) not null check (counted >= 0),
  expected numeric(12, 2) not null,
  difference numeric(12, 2) generated always as (counted - expected) stored,
  note text,
  operator_id uuid references public.operators (id) on delete set null,
  voided_at timestamptz,
  voided_by uuid references public.operators (id) on delete set null,
  void_reason text,
  created_at timestamptz not null default now(),
  check ((voided_at is null) = (void_reason is null))
);
create index cash_counts_at_idx on public.cash_counts (at desc);

alter table public.cash_movements enable row level security;
alter table public.cash_counts enable row level security;
create policy cash_movements_read on public.cash_movements for select to authenticated using (true);
create policy cash_counts_read on public.cash_counts for select to authenticated using (true);
revoke all on public.cash_movements, public.cash_counts from anon;
revoke insert, update, delete on public.cash_movements, public.cash_counts from authenticated;

-- Todos los ingresos de plata en [p_from, p_to), sin anulados.
-- Las entregas de pedidos no son ingresos: la plata entra con sus cobros.
create or replace function public.cash_entries(p_from timestamptz, p_to timestamptz)
returns table (at timestamptz, source text, ref_id uuid, order_id uuid,
               label text, method text, amount numeric, operator_id uuid)
language sql stable security invoker set search_path = '' as $$
  select t.transacted_at, 'order_payment', t.id, t.order_id,
         case t.payment_kind
           when 'deposit' then 'Seña'
           when 'balance' then 'Saldo'
           when 'full' then 'Pago total'
           else 'Cobro' end
         || ' · ' || coalesce(nullif(trim(o.title), ''), 'Pedido'),
         t.method, t.amount::numeric, t.operator_id
  from public.transactions t
  left join public.orders o on o.id = t.order_id
  where t.type = '3d_service' and t.voided_at is null
    and t.transacted_at >= p_from and t.transacted_at < p_to
  union all
  select s.sold_at, 'sale', s.id, null::uuid,
         'Venta · ' || coalesce((
           select string_agg(i.description
                    || case when i.quantity > 1 then ' ×' || i.quantity else '' end,
                    ', ' order by i.position)
           from public.sale_items i where i.sale_id = s.id), 'Venta'),
         s.method, s.amount::numeric, s.operator_id
  from public.sales s
  where s.order_id is null and s.voided_at is null
    and s.sold_at >= p_from and s.sold_at < p_to
  union all
  select f.created_at, 'filament', f.id, null::uuid,
         'Filamento · ' || f.color_label || ' · ' || f.line_label
         || case when f.quantity > 1 then ' ×' || f.quantity else '' end,
         f.payment, f.total::numeric, f.operator_id
  from public.filament_sales f
  where f.voided_at is null
    and f.created_at >= p_from and f.created_at < p_to
$$;

-- Efectivo que debería haber en p_at (por defecto, ahora).
create or replace function public.cash_expected(p_at timestamptz default null)
returns table (expected numeric, base numeric, since timestamptz,
               cash_in numeric, cash_out numeric)
language plpgsql security definer set search_path = '' as $$
declare
  v_at timestamptz := coalesce(p_at, clock_timestamp());
begin
  select c.counted, c.at into base, since
    from public.cash_counts c
    where c.voided_at is null and c.at < v_at
    order by c.at desc
    limit 1;
  base := coalesce(base, 0);
  select coalesce(sum(e.amount), 0) into cash_in
    from public.cash_entries(coalesce(since, '-infinity'::timestamptz),
                             v_at + interval '1 microsecond') e
    where e.method = 'cash' and (since is null or e.at > since);
  select coalesce(sum(m.amount), 0) into cash_out
    from public.cash_movements m
    where m.voided_at is null and m.at <= v_at
      and (since is null or m.at > since);
  expected := base + cash_in - cash_out;
  return next;
end;
$$;

-- Cortes del período con el esperado recalculado hoy (para avisar si cambió algo).
create or replace function public.cash_counts_between(p_from timestamptz, p_to timestamptz)
returns table (id uuid, at timestamptz, counted numeric, expected numeric,
               difference numeric, note text, operator_id uuid,
               voided_at timestamptz, void_reason text, expected_now numeric)
language sql security definer set search_path = '' as $$
  select c.id, c.at, c.counted, c.expected, c.difference, c.note, c.operator_id,
         c.voided_at, c.void_reason,
         (select x.expected from public.cash_expected(c.at) x)
  from public.cash_counts c
  where c.at >= p_from and c.at < p_to
  order by c.at desc
$$;

create or replace function public._cash_require_operator(p_operator uuid, p_admin boolean)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if p_operator is null or not exists (
    select 1 from public.operators o
    where o.id = p_operator and o.active and (not p_admin or o.role = 'admin')
  ) then
    if p_admin then
      raise exception 'Solo un admin puede anular movimientos de caja';
    end if;
    raise exception 'Poné tu PIN para usar la caja';
  end if;
end;
$$;

create or replace function public.register_cash_movement(
  p_kind text, p_amount numeric, p_reason text, p_operator uuid,
  p_order uuid default null, p_sale uuid default null
) returns public.cash_movements
language plpgsql security definer set search_path = '' as $$
declare v public.cash_movements;
begin
  perform public._cash_require_operator(p_operator, false);
  if p_kind is null or p_kind not in ('expense', 'withdrawal', 'refund') then
    raise exception 'Elegí el tipo de salida';
  end if;
  p_amount := round(p_amount, 2);
  if p_amount is null or p_amount <= 0 then
    raise exception 'Escribí el monto que sale';
  end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Escribí el motivo';
  end if;
  insert into public.cash_movements (kind, amount, reason, order_id, sale_id, operator_id)
    values (p_kind, p_amount, trim(p_reason), p_order, p_sale, p_operator)
    returning * into v;
  return v;
end;
$$;

create or replace function public.void_cash_movement(p_id uuid, p_operator uuid, p_reason text)
returns public.cash_movements
language plpgsql security definer set search_path = '' as $$
declare v public.cash_movements;
begin
  perform public._cash_require_operator(p_operator, true);
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Escribí el motivo de la anulación';
  end if;
  select * into v from public.cash_movements where id = p_id for update;
  if not found then raise exception 'No se encontró la salida'; end if;
  if v.voided_at is not null then raise exception 'La salida ya está anulada'; end if;
  update public.cash_movements
    set voided_at = now(), voided_by = p_operator, void_reason = trim(p_reason)
    where id = p_id returning * into v;
  return v;
end;
$$;

create or replace function public.register_cash_count(
  p_counted numeric, p_operator uuid, p_note text default null
) returns public.cash_counts
language plpgsql security definer set search_path = '' as $$
declare v public.cash_counts; v_at timestamptz; v_exp numeric;
begin
  perform public._cash_require_operator(p_operator, false);
  p_counted := round(p_counted, 2);
  if p_counted is null or p_counted < 0 then
    raise exception 'Escribí cuánto contaste';
  end if;
  -- Dos cortes a la vez: el segundo espera y parte del primero.
  perform pg_advisory_xact_lock(hashtext('public.cash_counts'));
  v_at := clock_timestamp();
  select x.expected into v_exp from public.cash_expected(v_at) x;
  insert into public.cash_counts (at, counted, expected, note, operator_id)
    values (v_at, p_counted, v_exp, nullif(trim(p_note), ''), p_operator)
    returning * into v;
  return v;
end;
$$;

create or replace function public.void_cash_count(p_id uuid, p_operator uuid, p_reason text)
returns public.cash_counts
language plpgsql security definer set search_path = '' as $$
declare v public.cash_counts;
begin
  perform public._cash_require_operator(p_operator, true);
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Escribí el motivo de la anulación';
  end if;
  select * into v from public.cash_counts where id = p_id for update;
  if not found then raise exception 'No se encontró el corte'; end if;
  if v.voided_at is not null then raise exception 'El corte ya está anulado'; end if;
  update public.cash_counts
    set voided_at = now(), voided_by = p_operator, void_reason = trim(p_reason)
    where id = p_id returning * into v;
  return v;
end;
$$;

revoke execute on function public._cash_require_operator(uuid, boolean)
  from public, anon, authenticated;
revoke execute on function
  public.cash_entries(timestamptz, timestamptz),
  public.cash_expected(timestamptz),
  public.cash_counts_between(timestamptz, timestamptz),
  public.register_cash_movement(text, numeric, text, uuid, uuid, uuid),
  public.void_cash_movement(uuid, uuid, text),
  public.register_cash_count(numeric, uuid, text),
  public.void_cash_count(uuid, uuid, text)
  from public, anon;
grant execute on function
  public.cash_entries(timestamptz, timestamptz),
  public.cash_expected(timestamptz),
  public.cash_counts_between(timestamptz, timestamptz),
  public.register_cash_movement(text, numeric, text, uuid, uuid, uuid),
  public.void_cash_movement(uuid, uuid, text),
  public.register_cash_count(numeric, uuid, text),
  public.void_cash_count(uuid, uuid, text)
  to authenticated;

do $$
declare
  v_admin uuid;
  v_op uuid;
  v_order uuid;
  v_free_order uuid;
  v_cust uuid;
  v_tx uuid;
  v_c1 public.cash_counts;
  v_c2 public.cash_counts;
  v_m public.cash_movements;
  v_e numeric;
  v_n int;
  v_failed boolean;
begin
  select id into v_admin from public.operators where role = 'admin' and active limit 1;
  select id into v_op from public.operators where role = 'operator' and active limit 1;
  assert v_admin is not null, 'falta un operador admin activo';
  select id, customer_id into v_order, v_cust from public.orders
    where status <> 'cancelled' limit 1;
  select o.id into v_free_order from public.orders o
    where not exists (select 1 from public.sales s where s.order_id = o.id) limit 1;

  -- 1. El primer corte es el fondo: lo esperado pasa a ser lo contado.
  v_c1 := public.register_cash_count(1000, v_admin, 'fondo');
  select x.expected into v_e from public.cash_expected() x;
  assert v_e = 1000, format('1: esperado 1000, dio %s', v_e);

  -- 2. Cobro de pedido en efectivo suma; en transferencia no.
  insert into public.transactions
    (type, order_id, customer_id, amount, method, payment_kind, operator_id, transacted_at)
  values ('3d_service', v_order, v_cust, 500, 'cash', 'deposit', v_admin, clock_timestamp())
  returning id into v_tx;
  insert into public.transactions
    (type, order_id, customer_id, amount, method, payment_kind, operator_id, transacted_at)
  values ('3d_service', v_order, v_cust, 700, 'transfer', 'balance', v_admin, clock_timestamp());
  select x.expected into v_e from public.cash_expected() x;
  assert v_e = 1500, format('2: esperado 1500, dio %s', v_e);

  -- 3. Venta de mostrador en efectivo suma; la entrega de un pedido no.
  insert into public.sales (sold_at, channel, method, list_total, amount, operator_id)
    values (clock_timestamp(), 'local', 'cash', 300, 300, v_admin);
  if v_free_order is not null then
    insert into public.sales (sold_at, channel, order_id, method, list_total, amount)
      values (clock_timestamp(), 'local', v_free_order, 'cash', 9999, 9999);
  end if;
  select x.expected into v_e from public.cash_expected() x;
  assert v_e = 1800, format('3: esperado 1800, dio %s', v_e);

  -- 4. Filamento en efectivo suma.
  insert into public.filament_sales
    (line_label, color_label, quantity, unit_price, payment, operator_id, created_at)
    values ('Línea', 'Color', 1, 200, 'cash', v_admin, clock_timestamp());
  select x.expected into v_e from public.cash_expected() x;
  assert v_e = 2000, format('4: esperado 2000, dio %s', v_e);

  -- 5. Una salida resta; anulada deja de restar.
  v_m := public.register_cash_movement('expense', 150, 'cinta', coalesce(v_op, v_admin));
  select x.expected into v_e from public.cash_expected() x;
  assert v_e = 1850, format('5a: esperado 1850, dio %s', v_e);
  perform public.void_cash_movement(v_m.id, v_admin, 'error de carga');
  select x.expected into v_e from public.cash_expected() x;
  assert v_e = 2000, format('5b: esperado 2000, dio %s', v_e);

  -- 6. Un operador que no es admin no puede anular.
  if v_op is not null then
    v_failed := false;
    begin
      perform public.void_cash_count(v_c1.id, v_op, 'prueba');
    exception when others then
      v_failed := true;
    end;
    assert v_failed, '6: un operador no admin anuló un corte';
  end if;

  -- 7. Segundo corte con faltante: guarda la foto y la diferencia.
  v_c2 := public.register_cash_count(1900, v_admin, null);
  assert v_c2.expected = 2000, format('7a: foto 2000, dio %s', v_c2.expected);
  assert v_c2.difference = -100, format('7b: diferencia -100, dio %s', v_c2.difference);
  select x.expected into v_e from public.cash_expected() x;
  assert v_e = 1900, format('7c: esperado 1900, dio %s', v_e);

  -- 8. Anular el segundo corte vuelve a partir del primero.
  perform public.void_cash_count(v_c2.id, v_admin, 'mal contado');
  select x.expected into v_e from public.cash_expected() x;
  assert v_e = 2000, format('8: esperado 2000, dio %s', v_e);

  -- 9. Un cobro anulado deja de sumar.
  update public.transactions
    set voided_at = clock_timestamp(), voided_by = v_admin, void_reason = 'prueba'
    where id = v_tx;
  select x.expected into v_e from public.cash_expected() x;
  assert v_e = 1500, format('9: esperado 1500, dio %s', v_e);

  -- 10. El primer corte no cambió para atrás.
  select count(*) into v_n from public.cash_counts_between(now() - interval '1 minute',
    clock_timestamp() + interval '1 minute') c
    where c.id = v_c1.id and c.expected_now = c.expected;
  assert v_n = 1, '10: el primer corte cambió';

  -- 11. cash_entries trae las tres fuentes y no la entrega del pedido.
  select count(distinct e.source) into v_n
    from public.cash_entries(now(), clock_timestamp() + interval '1 minute') e
    where e.operator_id = v_admin;
  assert v_n = 3, format('11a: 3 fuentes, dio %s', v_n);
  select count(*) into v_n
    from public.cash_entries(now(), clock_timestamp() + interval '1 minute') e
    where e.amount = 9999;
  assert v_n = 0, '11b: la entrega del pedido entró como ingreso';

  -- 12. anon no puede ejecutar nada; authenticated no ve el helper.
  assert not has_function_privilege('anon',
    'public.register_cash_count(numeric, uuid, text)', 'execute'), '12a: anon ejecuta';
  assert not has_function_privilege('authenticated',
    'public._cash_require_operator(uuid, boolean)', 'execute'), '12b: helper expuesto';

  raise exception 'CHECKS OK (rollback): 12 chequeos, operador no admin %',
    case when v_op is null then 'no probado' else 'probado' end;
end;
$$;
