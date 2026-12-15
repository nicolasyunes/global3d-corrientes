-- Caja por medio: un corte por cuenta, salidas con medio, pasajes entre cuentas
-- y lecturas de señas que quedan / saldos por cobrar.
-- Spec: docs/superpowers/specs/2026-12-15-caja-por-medio-design.md

-- Columnas nuevas. Lo ya cargado queda como efectivo (default).
alter table public.cash_counts
  add column method text not null default 'cash'
    check (method in ('cash', 'transfer', 'mercadopago', 'uala', 'brubank'));
create index cash_counts_method_at_idx on public.cash_counts (method, at desc);

alter table public.cash_movements
  add column method text not null default 'cash'
    check (method in ('cash', 'transfer', 'mercadopago', 'uala', 'brubank')),
  add column to_method text
    check (to_method is null
           or to_method in ('cash', 'transfer', 'mercadopago', 'uala', 'brubank'));
alter table public.cash_movements drop constraint cash_movements_kind_check;
alter table public.cash_movements add constraint cash_movements_kind_check
  check (kind in ('expense', 'withdrawal', 'refund', 'transfer'));
alter table public.cash_movements add constraint cash_movements_transfer_check
  check (((kind = 'transfer') = (to_method is not null))
         and to_method is distinct from method);

-- Cambian las firmas: se eliminan las viejas para no dejar sobrecargas.
drop function public.cash_entries(timestamptz, timestamptz);
drop function public.cash_expected(timestamptz);
drop function public.cash_counts_between(timestamptz, timestamptz);
drop function public.register_cash_movement(text, numeric, text, uuid, uuid, uuid);
drop function public.register_cash_count(numeric, uuid, text);

-- Medio que se puede cuadrar. 'other' no es una cuenta.
create or replace function public._cash_check_method(p_method text)
returns void language plpgsql immutable set search_path = '' as $$
begin
  if p_method is null then
    raise exception 'Elegí el medio';
  end if;
  if p_method not in ('cash', 'transfer', 'mercadopago', 'uala', 'brubank') then
    raise exception 'Ese medio no se cuadra';
  end if;
end;
$$;

-- Todos los ingresos de plata en [p_from, p_to), sin anulados.
-- Las entregas de pedidos no son ingresos: la plata entra con sus cobros.
create function public.cash_entries(p_from timestamptz, p_to timestamptz)
returns table (at timestamptz, source text, ref_id uuid, order_id uuid, kind text,
               label text, method text, amount numeric, operator_id uuid)
language sql stable security invoker set search_path = '' as $$
  select t.transacted_at, 'order_payment', t.id, t.order_id,
         coalesce(t.payment_kind, 'payment'),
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
  select s.sold_at, 'sale', s.id, null::uuid, 'counter',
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
  select f.created_at, 'filament', f.id, null::uuid, 'filament',
         'Filamento · ' || f.color_label || ' · ' || f.line_label
         || case when f.quantity > 1 then ' ×' || f.quantity else '' end,
         f.payment, f.total::numeric, f.operator_id
  from public.filament_sales f
  where f.voided_at is null
    and f.created_at >= p_from and f.created_at < p_to
$$;

-- Saldo que debería tener una cuenta en p_at (por defecto, ahora).
-- esperado = último corte de ESE medio + ingresos del medio + pasajes recibidos
--            - salidas del medio (incluye pasajes enviados).
create function public.cash_expected(p_at timestamptz default null, p_method text default 'cash')
returns table (expected numeric, base numeric, since timestamptz,
               cash_in numeric, cash_out numeric)
language plpgsql security definer set search_path = '' as $$
declare
  v_at timestamptz := coalesce(p_at, clock_timestamp());
begin
  perform public._cash_check_method(p_method);
  select c.counted, c.at into base, since
    from public.cash_counts c
    where c.voided_at is null and c.method = p_method and c.at < v_at
    order by c.at desc
    limit 1;
  base := coalesce(base, 0);
  select coalesce(sum(e.amount), 0) into cash_in
    from public.cash_entries(coalesce(since, '-infinity'::timestamptz),
                             v_at + interval '1 microsecond') e
    where e.method = p_method and (since is null or e.at > since);
  cash_in := cash_in + (
    select coalesce(sum(m.amount), 0)
    from public.cash_movements m
    where m.voided_at is null and m.kind = 'transfer' and m.to_method = p_method
      and m.at <= v_at and (since is null or m.at > since));
  select coalesce(sum(m.amount), 0) into cash_out
    from public.cash_movements m
    where m.voided_at is null and m.method = p_method
      and m.at <= v_at and (since is null or m.at > since);
  expected := base + cash_in - cash_out;
  return next;
end;
$$;

-- Cortes del período con el esperado recalculado hoy (para avisar si cambió algo).
create function public.cash_counts_between(p_from timestamptz, p_to timestamptz)
returns table (id uuid, at timestamptz, method text, counted numeric, expected numeric,
               difference numeric, note text, operator_id uuid,
               voided_at timestamptz, void_reason text, expected_now numeric)
language sql security definer set search_path = '' as $$
  select c.id, c.at, c.method, c.counted, c.expected, c.difference, c.note, c.operator_id,
         c.voided_at, c.void_reason,
         (select x.expected from public.cash_expected(c.at, c.method) x)
  from public.cash_counts c
  where c.at >= p_from and c.at < p_to
  order by c.at desc
$$;

create function public.register_cash_movement(
  p_kind text, p_amount numeric, p_reason text, p_operator uuid,
  p_order uuid default null, p_sale uuid default null,
  p_method text default 'cash', p_to_method text default null
) returns public.cash_movements
language plpgsql security definer set search_path = '' as $$
declare v public.cash_movements;
begin
  perform public._require_session(p_operator);
  perform public._cash_require_operator(p_operator, false);
  if p_kind is null or p_kind not in ('expense', 'withdrawal', 'refund', 'transfer') then
    raise exception 'Elegí el tipo de salida';
  end if;
  perform public._cash_check_method(p_method);
  if p_kind = 'transfer' then
    if p_to_method is null then
      raise exception 'Elegí a qué cuenta pasa la plata';
    end if;
    perform public._cash_check_method(p_to_method);
    if p_to_method = p_method then
      raise exception 'El origen y el destino tienen que ser distintos';
    end if;
    if p_order is not null or p_sale is not null then
      raise exception 'Un pasaje no se vincula a un cobro';
    end if;
  elsif p_to_method is not null then
    raise exception 'Solo un pasaje entre cuentas lleva cuenta de destino';
  end if;
  p_amount := round(p_amount, 2);
  if p_amount is null or p_amount <= 0 then
    raise exception 'Escribí el monto que sale';
  end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Escribí el motivo';
  end if;
  insert into public.cash_movements
    (kind, amount, reason, order_id, sale_id, operator_id, method, to_method)
    values (p_kind, p_amount, trim(p_reason), p_order, p_sale, p_operator,
            p_method, p_to_method)
    returning * into v;
  return v;
end;
$$;

create function public.register_cash_count(
  p_counted numeric, p_operator uuid, p_note text default null,
  p_method text default 'cash'
) returns public.cash_counts
language plpgsql security definer set search_path = '' as $$
declare v public.cash_counts; v_at timestamptz; v_exp numeric;
begin
  perform public._require_session(p_operator);
  perform public._cash_require_operator(p_operator, false);
  perform public._cash_check_method(p_method);
  p_counted := round(p_counted, 2);
  if p_counted is null or p_counted < 0 then
    raise exception 'Escribí cuánto contaste';
  end if;
  -- Dos cortes del mismo medio a la vez: el segundo espera y parte del primero.
  perform pg_advisory_xact_lock(hashtext('public.cash_counts:' || p_method));
  v_at := clock_timestamp();
  select x.expected into v_exp from public.cash_expected(v_at, p_method) x;
  insert into public.cash_counts (at, method, counted, expected, note, operator_id)
    values (v_at, p_method, p_counted, v_exp, nullif(trim(p_note), ''), p_operator)
    returning * into v;
  return v;
end;
$$;

-- Señas que quedan y saldos por cobrar: el front reparte las filas.
create function public.cash_open_orders()
returns table (order_id uuid, title text, status text, paid numeric, pending_balance numeric)
language sql stable security invoker set search_path = '' as $$
  select q.order_id, q.title, q.status, q.paid, q.pending_balance
  from (
    select o.id as order_id,
           coalesce(nullif(trim(o.title), ''), 'Pedido') as title,
           o.status::text as status,
           coalesce((select sum(t.amount) from public.transactions t
                     where t.order_id = o.id and t.type = '3d_service'
                       and t.voided_at is null), 0)::numeric as paid,
           coalesce(o.pending_balance, 0)::numeric as pending_balance
    from public.orders o
    where o.status <> 'cancelled'
  ) q
  where q.pending_balance > 0 or (q.status <> 'delivered' and q.paid > 0)
  order by q.title
$$;

revoke execute on function public._cash_check_method(text)
  from public, anon, authenticated;
revoke execute on function
  public.cash_entries(timestamptz, timestamptz),
  public.cash_expected(timestamptz, text),
  public.cash_counts_between(timestamptz, timestamptz),
  public.register_cash_movement(text, numeric, text, uuid, uuid, uuid, text, text),
  public.register_cash_count(numeric, uuid, text, text),
  public.cash_open_orders()
  from public, anon;
grant execute on function
  public.cash_entries(timestamptz, timestamptz),
  public.cash_expected(timestamptz, text),
  public.cash_counts_between(timestamptz, timestamptz),
  public.register_cash_movement(text, numeric, text, uuid, uuid, uuid, text, text),
  public.register_cash_count(numeric, uuid, text, text),
  public.cash_open_orders()
  to authenticated;
