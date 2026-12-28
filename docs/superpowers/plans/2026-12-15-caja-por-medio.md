# Caja por medio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** La pestaña Caja cuadra cada cuenta (Efectivo, Transferencia, Mercado Pago, Ualá, Brubank) con su propio corte, admite pasajes entre cuentas y muestra el cobrado por tipo × medio, las señas que quedan y los saldos por cobrar.

**Architecture:** En Postgres, `cash_counts` y `cash_movements` ganan `method` (y `to_method` para el pasaje, una sola fila); `cash_expected` calcula por cuenta; `cash_entries` gana `kind`; `cash_open_orders()` lee señas y saldos. En el front, `cash.ts` suma la lógica pura, `cash.api.ts` los accesos nuevos, y la pestaña se parte en tres componentes (`CashAccounts`, `CashBreakdown`, `CashOrders`) más las dos hojas ya existentes.

**Tech Stack:** Supabase (Postgres, PostgREST RPC), React 18 + Vite + TypeScript, React Router, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-15-caja-por-medio-design.md` (continúa `2026-11-19-caja-design.md`).

## Global Constraints

- Idioma de la interfaz y de los mensajes de error: castellano rioplatense.
- Medios que se cuadran: `cash`, `transfer`, `mercadopago`, `uala`, `brubank`. `other` no es una cuenta.
- Salidas: `expense` (Gasto), `withdrawal` (Retiro), `refund` (Devolución) y `transfer` (Pasaje entre cuentas, una sola fila con `method` = origen y `to_method` = destino).
- Cargar corte o salida: cualquier operador activo. Anular: solo operador `role = 'admin'`, con motivo. Nada se borra ni se edita.
- La entrega de un pedido (`sales.order_id is not null`) **nunca** es ingreso. `transactions.type = 'product_sale'` no se lee.
- Montos tipeados: `parseMoney` de `src/features/orders/orderDraft.ts`; mostrar con `pesos` de `src/features/sales/sales.ts`.
- Funciones de base: `security definer`, `set search_path = ''`, `revoke execute ... from public, anon`, `grant execute ... to authenticated` (salvo helpers `_cash_*`, que no se otorgan).
- **Guarda del pase de operador:** `register_cash_count` y `register_cash_movement` deben empezar con `perform public._require_session(p_operator);` justo después del `begin`, escrito a mano en las definiciones nuevas (la migración `20261214141017_operator_session.sql` se lo inyectó a las viejas y el `drop function` las elimina). `void_cash_count` y `void_cash_movement` no se tocan.
- Tests con Node 22 solo en el comando (PowerShell): `$env:PATH = "C:\Users\nyunes\AppData\Local\nvm\v22.22.3;" + $env:PATH; npx vitest run --exclude ".claude/**" --exclude "node_modules/**" <archivo>`. No usar `nvm use`.
- Antes de correr los chequeos y de aplicar la migración en `bukjmleercxlxbexekos`: **pedir OK al usuario** para cada una de las dos cosas.
- No commitear `.claude/launch.json`, `.atl/*`, `prompt-taller-3d.md`, `test-output.txt`, `.xlsx`, `hero-video/`. Usar `git add <archivos>` explícitos, nunca `git add -A`.
- Rama: `feature/caja-por-medio` (ya creada; sale de `feature/operator-session`, porque `master` todavía no tiene la Caja).
- Mensajes de commit terminan con `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Hasta que el front nuevo esté en producción **no se cargan cortes ni salidas de otros medios** (el front viejo los mostraría como efectivo).
- Si algo falla varias veces seguidas: parar y preguntar.

## Mapa de archivos

| Archivo | Qué hace |
|---|---|
| `supabase/migrations/20261215120000_cash_by_method.sql` (nuevo) | Columnas, funciones por medio, `cash_open_orders` |
| `supabase/checks/cash_method_checks.sql` (nuevo) | Chequeos con rollback; se corren **después** del texto de la migración, en la misma llamada |
| `src/lib/database.types.ts` | Tipos de las columnas y funciones nuevas |
| `src/features/cash/cash.ts` | Tipos y cálculos puros (matriz tipo × medio, señas/saldos, filtro por medio) |
| `src/features/cash/cash.api.ts` | Accesos por medio, `listLastCounts`, `listOpenOrders` |
| `src/features/cash/CashCountSheet.tsx` | Hoja de corte, ahora de un medio |
| `src/features/cash/CashOutSheet.tsx` | Hoja "Salida / pasaje" |
| `src/features/cash/CashAccounts.tsx` (nuevo) | Tarjetas por medio |
| `src/features/cash/CashBreakdown.tsx` (nuevo) | Tabla cobrado tipo × medio y fila de salidas |
| `src/features/cash/CashOrders.tsx` (nuevo) | Paneles "Señas que quedan" y "Saldos por cobrar" |
| `src/features/cash/CashTab.tsx` | Arma la pestaña con lo anterior |
| `src/features/cash/cash.css` | Estilos nuevos |

---

### Task 1: Migración por medio + chequeos con rollback

**Files:**
- Create: `supabase/migrations/20261215120000_cash_by_method.sql`
- Create: `supabase/checks/cash_method_checks.sql`

**Interfaces:**
- Produces (SQL, todo en `public`):
  - `cash_counts.method text not null default 'cash'`, `cash_movements.method text not null default 'cash'`, `cash_movements.to_method text null`; `kind` de movimientos suma `'transfer'`.
  - `cash_entries(p_from timestamptz, p_to timestamptz) returns table(at timestamptz, source text, ref_id uuid, order_id uuid, kind text, label text, method text, amount numeric, operator_id uuid)`; `kind` ∈ `deposit|balance|full|payment|counter|filament`.
  - `cash_expected(p_at timestamptz default null, p_method text default 'cash') returns table(expected numeric, base numeric, since timestamptz, cash_in numeric, cash_out numeric)`; `cash_in` incluye los pasajes recibidos y `cash_out` los enviados.
  - `cash_counts_between(p_from timestamptz, p_to timestamptz) returns table(id uuid, at timestamptz, method text, counted numeric, expected numeric, difference numeric, note text, operator_id uuid, voided_at timestamptz, void_reason text, expected_now numeric)`.
  - `register_cash_count(p_counted numeric, p_operator uuid, p_note text default null, p_method text default 'cash') returns cash_counts`.
  - `register_cash_movement(p_kind text, p_amount numeric, p_reason text, p_operator uuid, p_order uuid default null, p_sale uuid default null, p_method text default 'cash', p_to_method text default null) returns cash_movements`.
  - `cash_open_orders() returns table(order_id uuid, title text, status text, paid numeric, pending_balance numeric)`: pedidos no cancelados con saldo pendiente, o no entregados con algo cobrado.
  - `_cash_check_method(p_method text) returns void` (helper, sin grant).

- [ ] **Step 1: Escribir la migración**

`supabase/migrations/20261215120000_cash_by_method.sql`:

```sql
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
```

- [ ] **Step 2: Escribir el archivo de chequeos**

`supabase/checks/cash_method_checks.sql` (solo el bloque de chequeos; se manda **después** del texto de la migración, en la misma llamada, así no hay dos copias que se desfasen):

```sql
-- Verificación de la caja por medio.
-- Se corre en UNA sola llamada: primero el texto completo de
-- supabase/migrations/20261215120000_cash_by_method.sql y a continuación este bloque.
-- Termina siempre en error a propósito (rollback): no deja nada escrito.

do $$
declare
  v_admin uuid;
  v_op uuid;
  v_order uuid;
  v_cust uuid;
  v_c1 public.cash_counts;
  v_t1 public.cash_counts;
  v_t2 public.cash_counts;
  v_mp public.cash_counts;
  v_m public.cash_movements;
  v_p public.cash_movements;
  v_e numeric;
  v_n int;
  v_msg text;
  v_open_ok boolean;
begin
  select id into v_admin from public.operators where role = 'admin' and active limit 1;
  select id into v_op from public.operators where role = 'operator' and active limit 1;
  assert v_admin is not null, 'falta un operador admin activo';
  -- Prefiere un pedido abierto (no entregado ni cancelado) para probar señas.
  select id, customer_id into v_order, v_cust from public.orders
    where status <> 'cancelled'
    order by (status not in ('delivered', 'cancelled')) desc limit 1;
  select (status not in ('delivered', 'cancelled')) into v_open_ok
    from public.orders where id = v_order;

  -- 1. El primer corte de cada medio es su fondo.
  v_c1 := public.register_cash_count(1000, v_admin, 'fondo');
  v_t1 := public.register_cash_count(5000, v_admin, 'fondo', 'transfer');
  v_mp := public.register_cash_count(200, v_admin, null, 'mercadopago');
  select x.expected into v_e from public.cash_expected(null, 'cash') x;
  assert v_e = 1000, format('1a: efectivo 1000, dio %s', v_e);
  select x.expected into v_e from public.cash_expected(null, 'transfer') x;
  assert v_e = 5000, format('1b: transferencia 5000, dio %s', v_e);
  select x.expected into v_e from public.cash_expected(null, 'mercadopago') x;
  assert v_e = 200, format('1c: mercado pago 200, dio %s', v_e);

  -- 2. Un cobro por transferencia suma solo en transferencia.
  insert into public.transactions
    (type, order_id, customer_id, amount, method, payment_kind, operator_id, transacted_at)
  values ('3d_service', v_order, v_cust, 700, 'transfer', 'balance', v_admin, clock_timestamp());
  select x.expected into v_e from public.cash_expected(null, 'transfer') x;
  assert v_e = 5700, format('2a: transferencia 5700, dio %s', v_e);
  select x.expected into v_e from public.cash_expected(null, 'cash') x;
  assert v_e = 1000, format('2b: efectivo sigue en 1000, dio %s', v_e);

  -- 3. Seña en efectivo y cobro por Mercado Pago, cada uno en su cuenta.
  insert into public.transactions
    (type, order_id, customer_id, amount, method, payment_kind, operator_id, transacted_at)
  values ('3d_service', v_order, v_cust, 500, 'cash', 'deposit', v_admin, clock_timestamp());
  insert into public.transactions
    (type, order_id, customer_id, amount, method, payment_kind, operator_id, transacted_at)
  values ('3d_service', v_order, v_cust, 400, 'mercadopago', 'full', v_admin, clock_timestamp());
  select x.expected into v_e from public.cash_expected(null, 'cash') x;
  assert v_e = 1500, format('3a: efectivo 1500, dio %s', v_e);
  select x.expected into v_e from public.cash_expected(null, 'mercadopago') x;
  assert v_e = 600, format('3b: mercado pago 600, dio %s', v_e);
  select x.expected into v_e from public.cash_expected(null, 'transfer') x;
  assert v_e = 5700, format('3c: transferencia sigue en 5700, dio %s', v_e);

  -- 4. Una salida por transferencia resta solo de transferencia.
  v_m := public.register_cash_movement('expense', 100, 'comisión', coalesce(v_op, v_admin),
                                       null, null, 'transfer');
  select x.expected into v_e from public.cash_expected(null, 'transfer') x;
  assert v_e = 5600, format('4a: transferencia 5600, dio %s', v_e);
  select x.expected into v_e from public.cash_expected(null, 'cash') x;
  assert v_e = 1500, format('4b: efectivo sigue en 1500, dio %s', v_e);

  -- 5. Un pasaje resta en el origen y suma en el destino.
  v_p := public.register_cash_movement('transfer', 300, 'pasaje', v_admin,
                                       null, null, 'transfer', 'mercadopago');
  select x.expected into v_e from public.cash_expected(null, 'transfer') x;
  assert v_e = 5300, format('5a: transferencia 5300, dio %s', v_e);
  select x.expected into v_e from public.cash_expected(null, 'mercadopago') x;
  assert v_e = 900, format('5b: mercado pago 900, dio %s', v_e);
  select x.expected into v_e from public.cash_expected(null, 'cash') x;
  assert v_e = 1500, format('5c: efectivo sigue en 1500, dio %s', v_e);

  -- 6. Anular el pasaje revierte las dos puntas a la vez.
  perform public.void_cash_movement(v_p.id, v_admin, 'error de carga');
  select x.expected into v_e from public.cash_expected(null, 'transfer') x;
  assert v_e = 5600, format('6a: transferencia 5600, dio %s', v_e);
  select x.expected into v_e from public.cash_expected(null, 'mercadopago') x;
  assert v_e = 600, format('6b: mercado pago 600, dio %s', v_e);

  -- 7. Validaciones de medio y de pasaje.
  v_msg := null;
  begin perform public.register_cash_count(10, v_admin, null, 'other');
  exception when others then v_msg := sqlerrm; end;
  assert v_msg = 'Ese medio no se cuadra', format('7a: dio %s', v_msg);

  v_msg := null;
  begin perform public.register_cash_count(10, v_admin, null, null);
  exception when others then v_msg := sqlerrm; end;
  assert v_msg = 'Elegí el medio', format('7b: dio %s', v_msg);

  v_msg := null;
  begin perform public.register_cash_movement('transfer', 10, 'x', v_admin, null, null, 'cash', 'cash');
  exception when others then v_msg := sqlerrm; end;
  assert v_msg = 'El origen y el destino tienen que ser distintos', format('7c: dio %s', v_msg);

  v_msg := null;
  begin perform public.register_cash_movement('transfer', 10, 'x', v_admin, null, null, 'cash', null);
  exception when others then v_msg := sqlerrm; end;
  assert v_msg = 'Elegí a qué cuenta pasa la plata', format('7d: dio %s', v_msg);

  v_msg := null;
  begin perform public.register_cash_movement('expense', 10, 'x', v_admin, null, null, 'cash', 'transfer');
  exception when others then v_msg := sqlerrm; end;
  assert v_msg = 'Solo un pasaje entre cuentas lleva cuenta de destino', format('7e: dio %s', v_msg);

  v_msg := null;
  begin perform public.register_cash_movement('transfer', 10, 'x', v_admin, v_order, null, 'cash', 'transfer');
  exception when others then v_msg := sqlerrm; end;
  assert v_msg = 'Un pasaje no se vincula a un cobro', format('7f: dio %s', v_msg);

  -- 8. Los cortes de cada medio son independientes; anular vuelve al anterior del mismo medio.
  v_t2 := public.register_cash_count(5000, v_admin, null, 'transfer');
  assert v_t2.expected = 5600, format('8a: foto 5600, dio %s', v_t2.expected);
  assert v_t2.difference = -600, format('8b: diferencia -600, dio %s', v_t2.difference);
  select x.expected into v_e from public.cash_expected(null, 'transfer') x;
  assert v_e = 5000, format('8c: transferencia 5000, dio %s', v_e);
  select x.expected into v_e from public.cash_expected(null, 'mercadopago') x;
  assert v_e = 600, format('8d: mercado pago no cambió, dio %s', v_e);
  select x.expected into v_e from public.cash_expected(null, 'cash') x;
  assert v_e = 1500, format('8e: efectivo no cambió, dio %s', v_e);
  perform public.void_cash_count(v_t2.id, v_admin, 'mal contado');
  select x.expected into v_e from public.cash_expected(null, 'transfer') x;
  assert v_e = 5600, format('8f: vuelve a partir del primero, dio %s', v_e);

  -- 9. cash_counts_between trae el medio y el esperado recalculado por medio.
  select count(*) into v_n from public.cash_counts_between(now() - interval '1 minute',
    clock_timestamp() + interval '1 minute') c
    where c.id = v_t1.id and c.method = 'transfer' and c.expected_now = c.expected;
  assert v_n = 1, '9: el primer corte de transferencia cambió o perdió el medio';

  -- 10. cash_entries trae kind por fuente.
  insert into public.sales (sold_at, channel, method, list_total, amount, operator_id)
    values (clock_timestamp(), 'local', 'transfer', 300, 300, v_admin);
  insert into public.filament_sales
    (line_label, color_label, quantity, unit_price, payment, operator_id, created_at)
    values ('Línea', 'Color', 1, 200, 'cash', v_admin, clock_timestamp());
  select count(distinct e.kind) into v_n
    from public.cash_entries(now(), clock_timestamp() + interval '1 minute') e
    where e.operator_id = v_admin
      and e.kind in ('deposit', 'balance', 'full', 'counter', 'filament');
  assert v_n = 5, format('10: 5 kinds, dio %s', v_n);

  -- 11. cash_open_orders respeta su filtro y suma lo cobrado de un pedido abierto.
  select count(*) into v_n from public.cash_open_orders() q
    where not (q.pending_balance > 0 or (q.status <> 'delivered' and q.paid > 0));
  assert v_n = 0, '11a: cash_open_orders trajo filas que no corresponden';
  if v_open_ok then
    select count(*) into v_n from public.cash_open_orders() q
      where q.order_id = v_order and q.paid >= 1600;
    assert v_n = 1, '11b: la seña del pedido abierto no aparece';
  end if;

  -- 12. Un operador que no es admin no puede anular.
  if v_op is not null then
    v_msg := null;
    begin perform public.void_cash_count(v_c1.id, v_op, 'prueba');
    exception when others then v_msg := sqlerrm; end;
    assert v_msg is not null, '12: un operador no admin anuló un corte';
  end if;

  -- 13. Permisos: anon no ejecuta nada; el helper no está expuesto.
  assert not has_function_privilege('anon',
    'public.register_cash_count(numeric, uuid, text, text)', 'execute'), '13a: anon ejecuta';
  assert not has_function_privilege('anon',
    'public.cash_open_orders()', 'execute'), '13b: anon ejecuta cash_open_orders';
  assert not has_function_privilege('authenticated',
    'public._cash_check_method(text)', 'execute'), '13c: helper expuesto';
  assert has_function_privilege('authenticated',
    'public.cash_expected(timestamptz, text)', 'execute'), '13d: authenticated no ejecuta';

  -- 14. La guarda del pase de operador sigue en las cuatro funciones.
  assert position('_require_session' in pg_get_functiondef(
    'public.register_cash_count(numeric, uuid, text, text)'::regprocedure)) > 0,
    '14a: register_cash_count sin guarda';
  assert position('_require_session' in pg_get_functiondef(
    'public.register_cash_movement(text, numeric, text, uuid, uuid, uuid, text, text)'::regprocedure)) > 0,
    '14b: register_cash_movement sin guarda';
  assert position('_require_session' in pg_get_functiondef(
    'public.void_cash_count(uuid, uuid, text)'::regprocedure)) > 0,
    '14c: void_cash_count sin guarda';
  assert position('_require_session' in pg_get_functiondef(
    'public.void_cash_movement(uuid, uuid, text)'::regprocedure)) > 0,
    '14d: void_cash_movement sin guarda';

  raise exception 'CHECKS OK (rollback): 14 chequeos, operador no admin %, pedido abierto %',
    case when v_op is null then 'no probado' else 'probado' end,
    case when v_open_ok then 'probado' else 'no probado' end;
end;
$$;
```

- [ ] **Step 3: Pedir OK al usuario y correr los chequeos**

Mostrarle al usuario qué se va a correr (la migración + los chequeos contra producción, todo dentro de una transacción que termina en error a propósito) y esperar su sí. Después, con el conector de Supabase (`execute_sql`, proyecto `bukjmleercxlxbexekos`), mandar **en una sola llamada** el contenido completo de `supabase/migrations/20261215120000_cash_by_method.sql` seguido del contenido de `supabase/checks/cash_method_checks.sql`.

Expected: error con el mensaje `CHECKS OK (rollback): 14 chequeos, ...`. Cualquier otro error = falla: corregir la migración o los chequeos y repetir (máximo dos intentos; después parar y preguntar).

- [ ] **Step 4: Confirmar que no quedó nada**

Run (`execute_sql`):

```sql
select count(*) as columnas from information_schema.columns
 where table_schema = 'public' and table_name in ('cash_counts', 'cash_movements')
   and column_name in ('method', 'to_method');
```

Expected: `columnas = 0` (la migración todavía no está aplicada).

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261215120000_cash_by_method.sql supabase/checks/cash_method_checks.sql
git commit -m "feat(caja): migración de cortes y pasajes por medio, con chequeos

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Aplicar la migración y actualizar los tipos

**Files:**
- Modify: `src/lib/database.types.ts`
- Modify (si cambia la versión): nombre de `supabase/migrations/20261215120000_cash_by_method.sql`

**Interfaces:**
- Consumes: la migración de Task 1.
- Produces: `Database['public']['Tables']['cash_movements' | 'cash_counts']` con `method` y `to_method`; `Database['public']['Functions']` de `cash_entries`, `cash_expected`, `cash_counts_between`, `register_cash_movement`, `register_cash_count`, `cash_open_orders`, para que `supabase.rpc(...)` tipe.

- [ ] **Step 1: Pedir OK y aplicar**

Con el OK del usuario: `apply_migration` en `bukjmleercxlxbexekos`, nombre `cash_by_method`, con el contenido exacto de `supabase/migrations/20261215120000_cash_by_method.sql`.

Después, `list_migrations`: la última versión aplicada tiene que ser la nueva. Si la versión que asignó Supabase difiere de `20261215120000`, renombrar el archivo local a esa versión (como se hizo con `20261214135401_cash_register.sql`).

- [ ] **Step 2: Verificar en vivo, sin escribir**

Run (`execute_sql`):

```sql
select (select expected from public.cash_expected(null, 'cash')) as efectivo,
       (select since from public.cash_expected(null, 'transfer')) as transf_desde,
       (select count(*) from public.cash_open_orders()) as pedidos_abiertos;
```

Expected: `efectivo` = el mismo número que muestra hoy la tarjeta de efectivo en la pestaña Caja ($1.851.280 al momento de escribir el plan), `transf_desde = null` (todavía no hay cortes de transferencia) y `pedidos_abiertos` un número ≥ 0.

Run `get_advisors` (tipo `security`): no tiene que aparecer nada nuevo sobre `cash_*`.

- [ ] **Step 3: Actualizar los tipos**

Si el conector expone `generate_typescript_types`, usarlo y copiar **solo** lo que cambia (las dos tablas y las seis funciones). Si no, editar a mano `src/lib/database.types.ts`:

1. `cash_movements` (`Row`, `Insert`, `Update`): el `kind` pasa a `'expense' | 'withdrawal' | 'refund' | 'transfer'` y se agregan, justo debajo de `kind`:
   - `Row`: `method: string` y `to_method: string | null`
   - `Insert`: `method?: string` y `to_method?: string | null`
   - `Update`: `method?: string` y `to_method?: string | null`
2. `cash_counts` (`Row`, `Insert`, `Update`): agregar debajo de `at`:
   - `Row`: `method: string`
   - `Insert` y `Update`: `method?: string`
3. En `Functions`, reemplazar los bloques de `cash_entries`, `cash_expected`, `cash_counts_between`, `register_cash_movement` y `register_cash_count` por:

```ts
      cash_entries: {
        Args: { p_from: string; p_to: string }
        Returns: {
          at: string
          source: string
          ref_id: string
          order_id: string | null
          kind: string
          label: string
          method: string | null
          amount: number
          operator_id: string | null
        }[]
      }
      cash_expected: {
        Args: { p_at?: string | null; p_method?: string }
        Returns: {
          expected: number
          base: number
          since: string | null
          cash_in: number
          cash_out: number
        }[]
      }
      cash_counts_between: {
        Args: { p_from: string; p_to: string }
        Returns: {
          id: string
          at: string
          method: string
          counted: number
          expected: number
          difference: number
          note: string | null
          operator_id: string | null
          voided_at: string | null
          void_reason: string | null
          expected_now: number
        }[]
      }
      register_cash_movement: {
        Args: {
          p_kind: string
          p_amount: number
          p_reason: string
          p_operator: string
          p_order?: string
          p_sale?: string
          p_method?: string
          p_to_method?: string
        }
        Returns: Database['public']['Tables']['cash_movements']['Row']
      }
      register_cash_count: {
        Args: {
          p_counted: number
          p_operator: string
          p_note?: string
          p_method?: string
        }
        Returns: Database['public']['Tables']['cash_counts']['Row']
      }
      cash_open_orders: {
        Args: Record<PropertyKey, never>
        Returns: {
          order_id: string
          title: string
          status: string
          paid: number
          pending_balance: number
        }[]
      }
```

Después: `$env:PATH = "C:\Users\nyunes\AppData\Local\nvm\v22.22.3;" + $env:PATH; npx prettier --write src/lib/database.types.ts`.

- [ ] **Step 4: Typecheck**

Run: `$env:PATH = "C:\Users\nyunes\AppData\Local\nvm\v22.22.3;" + $env:PATH; npm run typecheck`
Expected: sin errores (el código de la Caja de hoy sigue compilando: las llamadas viejas usan solo parámetros que ahora son opcionales).

- [ ] **Step 5: Commit**

```bash
git add src/lib/database.types.ts supabase/migrations
git commit -m "chore(caja): migración por medio aplicada y tipos actualizados

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Lógica pura por medio (`cash.ts`)

**Files:**
- Modify: `src/features/cash/cash.ts`
- Modify: `src/features/cash/cash.test.ts`

**Interfaces:**
- Consumes: nada.
- Produces (todo exportado desde `cash.ts`):
  - tipos `EntryKind`, `AccountMethod`, `MethodAmounts`, `BreakdownRow`, `OpenOrder`; `MovementKind` suma `'transfer'`.
  - `CashEntry.kind: EntryKind`; `CashMovement.method: AccountMethod` y `.to_method: AccountMethod | null`; `CashCount.method: AccountMethod`.
  - `ACCOUNT_METHODS` (readonly de los 5 medios), `ENTRY_KIND_ROWS`.
  - `accountLabel(m: string | null): string`
  - `formatHour(iso: string, withDate: boolean): string`
  - `breakdownByKind(entries): { rows: BreakdownRow[]; totals: MethodAmounts; total: number }`
  - `outflowsByMethod(ms): MethodAmounts` (sin anuladas ni pasajes)
  - `splitOpenOrders(rows): { deposits: OpenOrder[]; balances: OpenOrder[]; depositsTotal: number; balancesTotal: number }`
  - `filterTimeline(rows: TimelineRow[], method: AccountMethod | 'all'): TimelineRow[]`
  - `routeLabel(m: CashMovement): string`

- [ ] **Step 1: Escribir los tests**

En `src/features/cash/cash.test.ts`, reemplazar el bloque de imports y los tres constructores del principio por:

```ts
import { describe, expect, it } from 'vitest'
import {
  accountLabel,
  bucketOf,
  breakdownByKind,
  cashOutTotal,
  countChanged,
  differenceTone,
  entryHref,
  filterTimeline,
  methodTotals,
  outflowsByMethod,
  routeLabel,
  splitOpenOrders,
  timeline,
  type CashCount,
  type CashEntry,
  type CashMovement,
  type OpenOrder,
} from './cash'

const entry = (p: Partial<CashEntry>): CashEntry => ({
  at: '2026-11-19T12:00:00Z',
  source: 'sale',
  ref_id: 'r1',
  order_id: null,
  kind: 'counter',
  label: 'Venta · Vaso',
  method: 'cash',
  amount: 1000,
  operator_id: null,
  ...p,
})
const movement = (p: Partial<CashMovement>): CashMovement => ({
  id: 'm1',
  at: '2026-11-19T13:00:00Z',
  kind: 'expense',
  amount: 200,
  reason: 'cinta',
  order_id: null,
  sale_id: null,
  method: 'cash',
  to_method: null,
  operator_id: null,
  voided_at: null,
  void_reason: null,
  ...p,
})
const count = (p: Partial<CashCount>): CashCount => ({
  id: 'c1',
  at: '2026-11-19T14:00:00Z',
  method: 'cash',
  counted: 800,
  expected: 800,
  difference: 0,
  note: null,
  operator_id: null,
  voided_at: null,
  void_reason: null,
  expected_now: 800,
  ...p,
})
const order = (p: Partial<OpenOrder>): OpenOrder => ({
  orderId: 'o1',
  title: 'Trofeos',
  status: 'in_queue',
  paid: 5000,
  pendingBalance: 5000,
  ...p,
})
```

Agregar al final del archivo (después del último `})` del describe de `entryHref`):

```ts
describe('accountLabel', () => {
  it('nombra cada cuenta y cae en Otros', () => {
    expect(accountLabel('cash')).toBe('Efectivo')
    expect(accountLabel('mercadopago')).toBe('Mercado Pago')
    expect(accountLabel(null)).toBe('Otros')
  })
})

describe('breakdownByKind', () => {
  const entries = [
    entry({ ref_id: 'a', kind: 'deposit', method: 'cash', amount: 5000 }),
    entry({ ref_id: 'b', kind: 'deposit', method: 'transfer', amount: 2000 }),
    entry({ ref_id: 'c', kind: 'balance', method: 'transfer', amount: 700 }),
    entry({ ref_id: 'd', kind: 'counter', method: 'uala', amount: 300 }),
    entry({ ref_id: 'e', kind: 'filament', method: null, amount: 50 }),
  ]

  it('arma la matriz tipo × medio con totales', () => {
    const out = breakdownByKind(entries)
    const deposit = out.rows.find((r) => r.key === 'deposit')!
    expect(deposit.label).toBe('Seña')
    expect(deposit.byMethod.cash).toBe(5000)
    expect(deposit.byMethod.transfer).toBe(2000)
    expect(deposit.total).toBe(7000)
    expect(out.rows.find((r) => r.key === 'filament')!.byMethod.other).toBe(50)
    expect(out.totals.transfer).toBe(2700)
    expect(out.total).toBe(8050)
  })

  it('oculta "Cobro sin tipo" si no hay, y lo muestra si hay', () => {
    expect(breakdownByKind(entries).rows.some((r) => r.key === 'payment')).toBe(false)
    const withPayment = breakdownByKind([entry({ kind: 'payment', amount: 90 })])
    expect(withPayment.rows.some((r) => r.key === 'payment')).toBe(true)
  })

  it('un tipo desconocido cuenta como cobro sin tipo', () => {
    const out = breakdownByKind([
      entry({ kind: 'rarisimo' as unknown as CashEntry['kind'], amount: 10 }),
    ])
    expect(out.rows.find((r) => r.key === 'payment')!.total).toBe(10)
    expect(out.total).toBe(10)
  })
})

describe('outflowsByMethod', () => {
  it('suma salidas por medio, sin anuladas ni pasajes', () => {
    const out = outflowsByMethod([
      movement({ amount: 200, method: 'cash' }),
      movement({ id: 'm2', amount: 100, method: 'transfer' }),
      movement({ id: 'm3', amount: 999, voided_at: 'x', void_reason: 'y' }),
      movement({ id: 'm4', kind: 'transfer', amount: 300, method: 'transfer', to_method: 'uala' }),
    ])
    expect(out.cash).toBe(200)
    expect(out.transfer).toBe(100)
    expect(out.uala).toBe(0)
  })
})

describe('splitOpenOrders', () => {
  it('separa señas que quedan de saldos por cobrar', () => {
    const out = splitOpenOrders([
      order({ orderId: 'a', status: 'in_queue', paid: 5000, pendingBalance: 5000 }),
      order({ orderId: 'b', status: 'delivered', paid: 6000, pendingBalance: 4000 }),
      order({ orderId: 'c', status: 'printing', paid: 0, pendingBalance: 3000 }),
      order({ orderId: 'd', status: 'cancelled', paid: 800, pendingBalance: 800 }),
      order({ orderId: 'e', status: 'finished', paid: 1000, pendingBalance: 0 }),
    ])
    expect(out.deposits.map((o) => o.orderId)).toEqual(['a', 'e'])
    expect(out.depositsTotal).toBe(6000)
    expect(out.balances.map((o) => o.orderId)).toEqual(['a', 'b', 'c'])
    expect(out.balancesTotal).toBe(12000)
  })
})

describe('filterTimeline', () => {
  const rows = timeline(
    [
      entry({ ref_id: 'x1', method: 'cash', at: '2026-11-19T10:00:00Z' }),
      entry({ ref_id: 'x2', method: 'transfer', at: '2026-11-19T11:00:00Z' }),
    ],
    [
      movement({ id: 'm1', method: 'cash', at: '2026-11-19T12:00:00Z' }),
      movement({
        id: 'm2',
        kind: 'transfer',
        method: 'transfer',
        to_method: 'mercadopago',
        at: '2026-11-19T12:30:00Z',
      }),
    ],
    [count({ id: 'c1', method: 'mercadopago', at: '2026-11-19T13:00:00Z' })],
    false,
  )

  it('con "all" devuelve todo', () => {
    expect(filterTimeline(rows, 'all')).toHaveLength(5)
  })

  it('filtra por la cuenta de cada fila; un pasaje aparece en origen y destino', () => {
    expect(filterTimeline(rows, 'cash').map((r) => r.key)).toEqual(['m-m1', 'e-sale-x1'])
    expect(filterTimeline(rows, 'transfer').map((r) => r.key)).toEqual(['m-m2', 'e-sale-x2'])
    expect(filterTimeline(rows, 'mercadopago').map((r) => r.key)).toEqual(['c-c1', 'm-m2'])
  })
})

describe('routeLabel', () => {
  it('dice de qué cuenta sale, o el pasaje origen → destino', () => {
    expect(routeLabel(movement({ method: 'transfer' }))).toBe('de Transferencia')
    expect(
      routeLabel(movement({ kind: 'transfer', method: 'transfer', to_method: 'mercadopago' })),
    ).toBe('Transferencia → Mercado Pago')
  })
})
```

- [ ] **Step 2: Correr y ver que falla**

Run: `$env:PATH = "C:\Users\nyunes\AppData\Local\nvm\v22.22.3;" + $env:PATH; npx vitest run --exclude ".claude/**" --exclude "node_modules/**" src/features/cash/cash.test.ts`
Expected: FAIL (no existen `accountLabel`, `breakdownByKind`, etc.).

- [ ] **Step 3: Implementar**

En `src/features/cash/cash.ts`:

1. Reemplazar las líneas 4-5 (`CashSource` y `MovementKind`) por:

```ts
export type CashSource = 'order_payment' | 'sale' | 'filament'
export type EntryKind =
  | 'deposit'
  | 'balance'
  | 'full'
  | 'payment'
  | 'counter'
  | 'filament'
export type MovementKind = 'expense' | 'withdrawal' | 'refund' | 'transfer'

// Cuentas que se cuadran con un corte propio. 'other' no es una cuenta.
export const ACCOUNT_METHODS = [
  'cash',
  'transfer',
  'mercadopago',
  'uala',
  'brubank',
] as const
export type AccountMethod = (typeof ACCOUNT_METHODS)[number]
```

2. En `CashEntry`, agregar `kind: EntryKind` debajo de `order_id`:

```ts
export interface CashEntry {
  at: string
  source: CashSource
  ref_id: string
  order_id: string | null
  kind: EntryKind
  label: string
  method: string | null
  amount: number
  operator_id: string | null
}
```

3. En `CashMovement`, agregar `method` y `to_method` debajo de `sale_id`:

```ts
  sale_id: string | null
  method: AccountMethod
  to_method: AccountMethod | null
  operator_id: string | null
```

4. En `CashCount`, agregar `method: AccountMethod` debajo de `at`.

5. En `MOVEMENT_KIND_LABELS`, agregar `transfer: 'Pasaje entre cuentas',`.

6. Al final del archivo, agregar:

```ts
export function accountLabel(m: string | null): string {
  return METHOD_BUCKETS.find((b) => b.key === m)?.label ?? 'Otros'
}

export function formatHour(iso: string, withDate: boolean): string {
  const d = new Date(iso)
  const t = d.toLocaleTimeString('es-AR', {
    hour: '2-digit',
    minute: '2-digit',
  })
  return withDate
    ? `${d.toLocaleDateString('es-AR', { day: 'numeric', month: 'short' })} ${t}`
    : t
}

export type MethodAmounts = Record<MethodBucket, number>

const zeroAmounts = (): MethodAmounts => ({
  cash: 0,
  transfer: 0,
  mercadopago: 0,
  uala: 0,
  brubank: 0,
  other: 0,
})

export const ENTRY_KIND_ROWS = [
  { key: 'deposit', label: 'Seña' },
  { key: 'balance', label: 'Saldo' },
  { key: 'full', label: 'Pago total' },
  { key: 'payment', label: 'Cobro sin tipo' },
  { key: 'counter', label: 'Mostrador' },
  { key: 'filament', label: 'Filamento' },
] as const satisfies readonly { key: EntryKind; label: string }[]

export interface BreakdownRow {
  key: EntryKind
  label: string
  byMethod: MethodAmounts
  total: number
}

// Cobrado del período: tipo (seña, saldo, mostrador…) × medio, con totales.
export function breakdownByKind(entries: readonly CashEntry[]) {
  const rows: BreakdownRow[] = ENTRY_KIND_ROWS.map((k) => ({
    key: k.key,
    label: k.label,
    byMethod: zeroAmounts(),
    total: 0,
  }))
  const fallback = rows.find((r) => r.key === 'payment')!
  const totals = zeroAmounts()
  let total = 0
  for (const e of entries) {
    const row = rows.find((r) => r.key === e.kind) ?? fallback
    const b = bucketOf(e.method)
    row.byMethod[b] += e.amount
    row.total += e.amount
    totals[b] += e.amount
    total += e.amount
  }
  return {
    rows: rows.filter((r) => r.key !== 'payment' || r.total !== 0),
    totals,
    total,
  }
}

// Salidas por medio. Los pasajes entre cuentas no son salidas: mueven plata.
export function outflowsByMethod(ms: readonly CashMovement[]): MethodAmounts {
  const out = zeroAmounts()
  for (const m of ms) {
    if (m.voided_at || m.kind === 'transfer') continue
    out[bucketOf(m.method)] += m.amount
  }
  return out
}

export interface OpenOrder {
  orderId: string
  title: string
  status: string
  paid: number
  pendingBalance: number
}

// Señas que quedan (cobrado en pedidos sin entregar) y saldos por cobrar.
export function splitOpenOrders(rows: readonly OpenOrder[]) {
  const deposits = rows.filter(
    (o) => o.status !== 'delivered' && o.status !== 'cancelled' && o.paid > 0,
  )
  const balances = rows.filter(
    (o) => o.status !== 'cancelled' && o.pendingBalance > 0,
  )
  return {
    deposits,
    balances,
    depositsTotal: deposits.reduce((s, o) => s + o.paid, 0),
    balancesTotal: balances.reduce((s, o) => s + o.pendingBalance, 0),
  }
}

// Un pasaje aparece tanto en la cuenta de origen como en la de destino.
export function filterTimeline(
  rows: readonly TimelineRow[],
  method: AccountMethod | 'all',
): TimelineRow[] {
  if (method === 'all') return [...rows]
  return rows.filter((r) => {
    if (r.type === 'entry') return bucketOf(r.entry.method) === method
    if (r.type === 'count') return r.count.method === method
    return r.movement.method === method || r.movement.to_method === method
  })
}

export function routeLabel(m: CashMovement): string {
  return m.kind === 'transfer'
    ? `${accountLabel(m.method)} → ${accountLabel(m.to_method)}`
    : `de ${accountLabel(m.method)}`
}
```

- [ ] **Step 4: Correr y ver que pasa**

Run: el mismo comando del Step 2.
Expected: PASS (todos, los viejos incluidos).

- [ ] **Step 5: Typecheck y commit**

Run: `$env:PATH = "C:\Users\nyunes\AppData\Local\nvm\v22.22.3;" + $env:PATH; npm run typecheck`
Expected: sin errores. Si falla por `CashMovement`/`CashCount` en otro archivo que construya esos tipos tipados, agregar los campos nuevos ahí (los tests de `CashTab`/`CashSheets` usan objetos sin tipar, así que no deberían fallar).

```bash
git add src/features/cash/cash.ts src/features/cash/cash.test.ts
git commit -m "feat(caja): lógica por medio, matriz tipo × medio y señas/saldos

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Acceso a datos por medio (`cash.api.ts`)

**Files:**
- Modify: `src/features/cash/cash.api.ts`
- Modify: `src/features/cash/cash.api.test.ts`

**Interfaces:**
- Consumes: tipos y `ACCOUNT_METHODS` de Task 3; funciones y tablas de Task 1.
- Produces:
  - `getCashExpected(method?: AccountMethod): Promise<CashExpected>` (default `'cash'`)
  - `getAllExpected(): Promise<Record<AccountMethod, CashExpected>>`
  - `listLastCounts(): Promise<Record<AccountMethod, CashCount | null>>` (último corte no anulado de cada medio)
  - `listOpenOrders(): Promise<OpenOrder[]>`
  - `registerCashMovement(input: { kind: MovementKind; amount: number; reason: string; orderId?: string | null; saleId?: string | null; method?: AccountMethod; toMethod?: AccountMethod | null }, operatorId: string | null): Promise<CashMovement>`
  - `registerCashCount(counted: number, operatorId: string | null, note: string, method?: AccountMethod): Promise<CashCount>`
  - **Se elimina** `listUnpaidDeliveries` y el tipo `UnpaidDelivery` (lo reemplaza `listOpenOrders`).
  - Sin cambios: `listCashEntries`, `listCashMovements`, `listCashCounts`, `voidCashMovement`, `voidCashCount`.

- [ ] **Step 1: Ajustar los tests**

En `src/features/cash/cash.api.test.ts`:

1. En el `builder` del mock, agregar `eq` y `limit` debajo de `order: () => q,`:

```ts
      order: () => q,
      eq: (...a: unknown[]) => (filters.push(['eq', ...a]), q),
      limit: () => q,
```

2. Reemplazar el bloque de imports de `./cash.api` por:

```ts
import {
  getAllExpected,
  getCashExpected,
  listCashCounts,
  listCashEntries,
  listLastCounts,
  listOpenOrders,
  registerCashCount,
  registerCashMovement,
  voidCashCount,
} from './cash.api'
```

3. Reemplazar el test `'getCashExpected devuelve la primera fila con números'` por estos dos:

```ts
  it('getCashExpected pide el medio y devuelve la primera fila con números', async () => {
    h.rpcData.cash_expected = [
      {
        expected: '1900',
        base: '1000',
        since: '2026-11-19T09:00:00Z',
        cash_in: '1000',
        cash_out: '100',
      },
    ]
    expect(await getCashExpected('transfer')).toEqual({
      expected: 1900,
      base: 1000,
      since: '2026-11-19T09:00:00Z',
      cash_in: 1000,
      cash_out: 100,
    })
    expect(h.rpcCalls[0]).toEqual({
      fn: 'cash_expected',
      args: { p_method: 'transfer' },
    })
  })

  it('getAllExpected pide una vez cada cuenta', async () => {
    h.rpcData.cash_expected = [
      { expected: '10', base: '0', since: null, cash_in: '10', cash_out: '0' },
    ]
    const out = await getAllExpected()
    expect(h.rpcCalls.map((c) => c.args.p_method)).toEqual([
      'cash',
      'transfer',
      'mercadopago',
      'uala',
      'brubank',
    ])
    expect(out.uala.expected).toBe(10)
    expect(out.cash.since).toBeNull()
  })
```

4. En el test `'listCashCounts convierte montos'`, agregar `method: 'transfer',` debajo de `at: 'x',` y al final del test agregar `expect(c.method).toBe('transfer')`.

5. Borrar completo el test `'listUnpaidDeliveries deja solo entregas con saldo'` y agregar en su lugar:

```ts
  it('listLastCounts trae el último corte no anulado de cada cuenta', async () => {
    h.tableData.cash_counts = [
      {
        id: 'c1',
        at: '2026-11-19T09:00:00Z',
        method: 'cash',
        counted: '900',
        expected: '1000',
        difference: '-100',
        note: null,
        operator_id: null,
        voided_at: null,
        void_reason: null,
      },
    ]
    const out = await listLastCounts()
    const calls = h.fromCalls.filter((c) => c.table === 'cash_counts')
    expect(calls).toHaveLength(5)
    expect(calls[1].filters).toContainEqual(['eq', 'method', 'transfer'])
    expect(calls[0].filters).toContainEqual(['is', 'voided_at', null])
    expect(out.cash?.counted).toBe(900)
    expect(out.cash?.expected_now).toBe(1000)
  })

  it('listLastCounts deja null una cuenta sin cortes', async () => {
    const out = await listLastCounts()
    expect(out.brubank).toBeNull()
  })

  it('listOpenOrders pasa a número y a camelCase', async () => {
    h.rpcData.cash_open_orders = [
      {
        order_id: 'o1',
        title: 'Trofeos',
        status: 'in_queue',
        paid: '5000.00',
        pending_balance: '2500.00',
      },
    ]
    expect(await listOpenOrders()).toEqual([
      {
        orderId: 'o1',
        title: 'Trofeos',
        status: 'in_queue',
        paid: 5000,
        pendingBalance: 2500,
      },
    ])
    expect(h.rpcCalls[0].fn).toBe('cash_open_orders')
  })
```

6. Reemplazar el test `'registerCashMovement manda los parámetros de la función'` por:

```ts
  it('registerCashMovement manda los parámetros de la función', async () => {
    h.rpcData.register_cash_movement = {
      id: 'm1',
      at: 'x',
      kind: 'refund',
      amount: '300',
      reason: 'seña',
      order_id: 'o1',
      sale_id: null,
      method: 'cash',
      to_method: null,
      operator_id: 'op1',
      voided_at: null,
      void_reason: null,
    }
    const m = await registerCashMovement(
      { kind: 'refund', amount: 300, reason: 'seña', orderId: 'o1' },
      'op1',
    )
    expect(h.rpcCalls[0]).toEqual({
      fn: 'register_cash_movement',
      args: {
        p_kind: 'refund',
        p_amount: 300,
        p_reason: 'seña',
        p_operator: 'op1',
        p_order: 'o1',
        p_sale: null,
        p_method: 'cash',
        p_to_method: null,
      },
    })
    expect(m.amount).toBe(300)
  })

  it('registerCashMovement manda el medio y el destino de un pasaje', async () => {
    h.rpcData.register_cash_movement = {
      id: 'm2',
      at: 'x',
      kind: 'transfer',
      amount: '300',
      reason: 'pasaje',
      order_id: null,
      sale_id: null,
      method: 'transfer',
      to_method: 'mercadopago',
      operator_id: 'op1',
      voided_at: null,
      void_reason: null,
    }
    const m = await registerCashMovement(
      {
        kind: 'transfer',
        amount: 300,
        reason: 'pasaje',
        method: 'transfer',
        toMethod: 'mercadopago',
      },
      'op1',
    )
    expect(h.rpcCalls[0].args).toMatchObject({
      p_kind: 'transfer',
      p_method: 'transfer',
      p_to_method: 'mercadopago',
    })
    expect(m.to_method).toBe('mercadopago')
  })
```

7. Reemplazar el test `'registerCashCount devuelve el corte con expected_now = expected'` por:

```ts
  it('registerCashCount devuelve el corte con expected_now = expected', async () => {
    h.rpcData.register_cash_count = {
      id: 'c1',
      at: 'x',
      method: 'cash',
      counted: '900',
      expected: '1000',
      difference: '-100',
      note: null,
      operator_id: 'op1',
      voided_at: null,
      void_reason: null,
    }
    const c = await registerCashCount(900, 'op1', '  ')
    expect(h.rpcCalls[0].args).toEqual({
      p_counted: 900,
      p_operator: 'op1',
      p_note: null,
      p_method: 'cash',
    })
    expect(c.expected_now).toBe(1000)
  })

  it('registerCashCount manda el medio del corte', async () => {
    h.rpcData.register_cash_count = {
      id: 'c2',
      at: 'x',
      method: 'uala',
      counted: '50',
      expected: '50',
      difference: '0',
      note: null,
      operator_id: 'op1',
      voided_at: null,
      void_reason: null,
    }
    const c = await registerCashCount(50, 'op1', 'x', 'uala')
    expect(h.rpcCalls[0].args.p_method).toBe('uala')
    expect(c.method).toBe('uala')
  })
```

- [ ] **Step 2: Correr y ver que falla**

Run: `$env:PATH = "C:\Users\nyunes\AppData\Local\nvm\v22.22.3;" + $env:PATH; npx vitest run --exclude ".claude/**" --exclude "node_modules/**" src/features/cash/cash.api.test.ts`
Expected: FAIL (faltan `getAllExpected`, `listLastCounts`, `listOpenOrders` y los parámetros nuevos).

- [ ] **Step 3: Implementar**

En `src/features/cash/cash.api.ts`:

1. Reemplazar el bloque de imports de `./cash` por:

```ts
import {
  ACCOUNT_METHODS,
  type AccountMethod,
  type CashCount,
  type CashEntry,
  type CashExpected,
  type CashMovement,
  type MovementKind,
  type OpenOrder,
} from './cash'
```

2. Reemplazar `toMovement` y `toCount` por:

```ts
function toMovement(r: Raw): CashMovement {
  return {
    ...(r as unknown as CashMovement),
    amount: num(r.amount),
    method: (r.method as AccountMethod | undefined) ?? 'cash',
    to_method: (r.to_method as AccountMethod | null | undefined) ?? null,
  }
}

function toCount(r: Raw): CashCount {
  const expected = num(r.expected)
  return {
    ...(r as unknown as CashCount),
    method: (r.method as AccountMethod | undefined) ?? 'cash',
    counted: num(r.counted),
    expected,
    difference: num(r.difference),
    expected_now: r.expected_now == null ? expected : num(r.expected_now),
  }
}
```

3. Reemplazar `getCashExpected` por estas dos funciones:

```ts
export async function getCashExpected(
  method: AccountMethod = 'cash',
): Promise<CashExpected> {
  const { data, error } = await supabase.rpc('cash_expected', {
    p_method: method,
  })
  if (error) fail(error)
  const r = ((data as Raw[] | null) ?? [])[0] ?? {}
  return {
    expected: num(r.expected),
    base: num(r.base),
    since: (r.since as string | null) ?? null,
    cash_in: num(r.cash_in),
    cash_out: num(r.cash_out),
  }
}

export async function getAllExpected(): Promise<
  Record<AccountMethod, CashExpected>
> {
  const rows = await Promise.all(ACCOUNT_METHODS.map((m) => getCashExpected(m)))
  return Object.fromEntries(
    ACCOUNT_METHODS.map((m, i) => [m, rows[i]]),
  ) as Record<AccountMethod, CashExpected>
}
```

4. Borrar el tipo `UnpaidDelivery` y la función `listUnpaidDeliveries` completos, y poner en su lugar:

```ts
// Último corte no anulado de cada cuenta, sin importar el período mostrado.
export async function listLastCounts(): Promise<
  Record<AccountMethod, CashCount | null>
> {
  const rows = await Promise.all(
    ACCOUNT_METHODS.map(async (m) => {
      const { data, error } = await supabase
        .from('cash_counts')
        .select('*')
        .eq('method', m)
        .is('voided_at', null)
        .order('at', { ascending: false })
        .limit(1)
      if (error) fail(error)
      const r = ((data ?? []) as Raw[])[0]
      return r ? toCount(r) : null
    }),
  )
  return Object.fromEntries(
    ACCOUNT_METHODS.map((m, i) => [m, rows[i]]),
  ) as Record<AccountMethod, CashCount | null>
}

// Pedidos con saldo pendiente o con algo cobrado y sin entregar.
export async function listOpenOrders(): Promise<OpenOrder[]> {
  const { data, error } = await supabase.rpc('cash_open_orders', {})
  if (error) fail(error)
  return ((data as Raw[] | null) ?? []).map((r) => ({
    orderId: r.order_id as string,
    title: r.title as string,
    status: r.status as string,
    paid: num(r.paid),
    pendingBalance: num(r.pending_balance),
  }))
}
```

5. Reemplazar `registerCashMovement` y `registerCashCount` por:

```ts
export async function registerCashMovement(
  input: {
    kind: MovementKind
    amount: number
    reason: string
    orderId?: string | null
    saleId?: string | null
    method?: AccountMethod
    toMethod?: AccountMethod | null
  },
  operatorId: string | null,
): Promise<CashMovement> {
  const { data, error } = await supabase.rpc('register_cash_movement', {
    p_kind: input.kind,
    p_amount: input.amount,
    p_reason: input.reason,
    p_operator: operatorId as string,
    p_order: input.orderId ?? null,
    p_sale: input.saleId ?? null,
    p_method: input.method ?? 'cash',
    p_to_method: input.toMethod ?? null,
  } as never)
  if (error) fail(error)
  return toMovement(data as unknown as Raw)
}

export async function registerCashCount(
  counted: number,
  operatorId: string | null,
  note: string,
  method: AccountMethod = 'cash',
): Promise<CashCount> {
  const { data, error } = await supabase.rpc('register_cash_count', {
    p_counted: counted,
    p_operator: operatorId as string,
    p_note: note.trim() || null,
    p_method: method,
  } as never)
  if (error) fail(error)
  return toCount(data as unknown as Raw)
}
```

- [ ] **Step 4: Correr y ver que pasa**

Run: el mismo comando del Step 2.
Expected: PASS.

- [ ] **Step 5: Commit**

(No correr typecheck todavía: `CashTab.tsx` importa `listUnpaidDeliveries`, que se elimina acá; se arregla en la Task 7. Los tests de la pestaña tampoco se corren hasta entonces.)

```bash
git add src/features/cash/cash.api.ts src/features/cash/cash.api.test.ts
git commit -m "feat(caja): accesos por medio, último corte por cuenta y pedidos abiertos

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Hojas "Hacer corte" por medio y "Salida / pasaje"

**Files:**
- Modify: `src/features/cash/CashCountSheet.tsx`
- Rewrite: `src/features/cash/CashOutSheet.tsx`
- Rewrite: `src/features/cash/CashSheets.test.tsx`

**Interfaces:**
- Consumes: `registerCashCount(counted, operatorId, note, method)`, `registerCashMovement(input, operatorId)` (Task 4); `ACCOUNT_METHODS`, `accountLabel`, `AccountMethod`, `MOVEMENT_KIND_LABELS`, `CashEntry`, `CashExpected`, `differenceTone` (Task 3).
- Produces:
  - `CashCountSheet` props `{ open: boolean; method: AccountMethod; expected: CashExpected | null; onClose: () => void; onSaved: () => void }`. El diálogo sigue llamándose "Hacer corte"; el título dice `Hacer corte · <cuenta>`; el campo se llama "Efectivo contado" (efectivo) o `Saldo contado en <cuenta>` (resto).
  - `CashOutSheet` props sin cambios (`{ open; entries; onClose; onSaved }`); el diálogo pasa a llamarse "Salida / pasaje"; gana selector de medio y el tipo "Pasaje entre cuentas".

- [ ] **Step 1: Escribir los tests**

Reemplazar `src/features/cash/CashSheets.test.tsx` por:

```tsx
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  registerCashCount: vi.fn(),
  registerCashMovement: vi.fn(),
}))
vi.mock('./cash.api', () => api)
const op = vi.hoisted(() => ({
  current: { id: 'op1' } as { id: string } | null,
}))
vi.mock('@/features/operators/operator-context', () => ({
  useOperator: () => ({ current: op.current }),
}))

import CashCountSheet from './CashCountSheet'
import CashOutSheet from './CashOutSheet'

const EXPECTED = {
  expected: 15000,
  base: 10000,
  since: '2026-11-19T09:00:00Z',
  cash_in: 5000,
  cash_out: 0,
}

const saved = (p: Record<string, unknown> = {}) => ({
  id: 'c1',
  at: 'x',
  method: 'cash',
  counted: 14000,
  expected: 15000,
  difference: -1000,
  note: null,
  operator_id: 'op1',
  voided_at: null,
  void_reason: null,
  expected_now: 15000,
  ...p,
})

describe('CashCountSheet', () => {
  beforeEach(() => {
    api.registerCashCount.mockReset()
    op.current = { id: 'op1' }
  })

  it('muestra lo esperado, guarda lo contado y la diferencia', async () => {
    api.registerCashCount.mockResolvedValue(saved())
    const onSaved = vi.fn()
    render(
      <CashCountSheet
        open
        method="cash"
        expected={EXPECTED}
        onClose={() => {}}
        onSaved={onSaved}
      />,
    )
    expect(screen.getByText('$15.000')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Efectivo contado'), {
      target: { value: '14.000' },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Guardar corte' }))
    })
    expect(api.registerCashCount).toHaveBeenCalledWith(
      14000,
      'op1',
      '',
      'cash',
    )
    expect(screen.getByText(/Faltan/)).toHaveTextContent('$1.000')
    fireEvent.click(screen.getByRole('button', { name: 'Listo' }))
    expect(onSaved).toHaveBeenCalled()
  })

  it('corta la cuenta que le pasan y lo dice en el título', async () => {
    api.registerCashCount.mockResolvedValue(
      saved({ method: 'transfer', counted: 5000, expected: 5000, difference: 0 }),
    )
    render(
      <CashCountSheet
        open
        method="transfer"
        expected={EXPECTED}
        onClose={() => {}}
        onSaved={() => {}}
      />,
    )
    expect(
      screen.getByRole('heading', { name: 'Hacer corte · Transferencia' }),
    ).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Saldo contado en Transferencia'), {
      target: { value: '5000' },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Guardar corte' }))
    })
    expect(api.registerCashCount).toHaveBeenCalledWith(
      5000,
      'op1',
      '',
      'transfer',
    )
    expect(screen.getByText(/Cierra justo/)).toBeInTheDocument()
  })

  it('no deja guardar vacío ni sin PIN', async () => {
    render(
      <CashCountSheet
        open
        method="cash"
        expected={EXPECTED}
        onClose={() => {}}
        onSaved={() => {}}
      />,
    )
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Guardar corte' }))
    })
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Escribí cuánto contaste',
    )
    expect(api.registerCashCount).not.toHaveBeenCalled()
  })

  it('sin operador pide el PIN y deshabilita guardar', () => {
    op.current = null
    render(
      <CashCountSheet
        open
        method="cash"
        expected={EXPECTED}
        onClose={() => {}}
        onSaved={() => {}}
      />,
    )
    expect(
      screen.getByText('Poné tu PIN para usar la caja'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar corte' })).toBeDisabled()
  })
})

describe('CashOutSheet', () => {
  beforeEach(() => {
    api.registerCashMovement.mockReset().mockResolvedValue({})
    op.current = { id: 'op1' }
  })

  const entries = [
    {
      at: '2026-11-19T10:00:00Z',
      source: 'order_payment' as const,
      ref_id: 't1',
      order_id: 'o1',
      kind: 'deposit' as const,
      label: 'Seña · Trofeos',
      method: 'cash',
      amount: 5000,
      operator_id: null,
    },
    {
      at: '2026-11-19T11:00:00Z',
      source: 'sale' as const,
      ref_id: 's1',
      order_id: null,
      kind: 'counter' as const,
      label: 'Venta · Vaso',
      method: 'cash',
      amount: 3000,
      operator_id: null,
    },
  ]

  const renderSheet = (onSaved = () => {}) =>
    render(
      <CashOutSheet
        open
        entries={entries}
        onClose={() => {}}
        onSaved={onSaved}
      />,
    )

  it('carga un gasto de efectivo con monto y motivo', async () => {
    const onSaved = vi.fn()
    renderSheet(onSaved)
    expect(
      screen.getByRole('dialog', { name: 'Salida / pasaje' }),
    ).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Monto'), {
      target: { value: '2.500' },
    })
    fireEvent.change(screen.getByLabelText('Motivo'), {
      target: { value: 'cinta' },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Guardar salida' }))
    })
    expect(api.registerCashMovement).toHaveBeenCalledWith(
      {
        kind: 'expense',
        amount: 2500,
        reason: 'cinta',
        orderId: null,
        saleId: null,
        method: 'cash',
        toMethod: null,
      },
      'op1',
    )
    expect(onSaved).toHaveBeenCalled()
  })

  it('un gasto puede salir de otra cuenta', async () => {
    renderSheet()
    fireEvent.change(screen.getByLabelText('Medio'), {
      target: { value: 'transfer' },
    })
    fireEvent.change(screen.getByLabelText('Monto'), {
      target: { value: '100' },
    })
    fireEvent.change(screen.getByLabelText('Motivo'), {
      target: { value: 'comisión' },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Guardar salida' }))
    })
    expect(api.registerCashMovement).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'expense', method: 'transfer', toMethod: null }),
      'op1',
    )
  })

  it('una devolución puede apuntar al cobro de un pedido', async () => {
    renderSheet()
    fireEvent.click(screen.getByRole('radio', { name: 'Devolución' }))
    fireEvent.change(screen.getByLabelText('¿De qué cobro?'), {
      target: { value: 'order_payment:t1' },
    })
    fireEvent.change(screen.getByLabelText('Monto'), {
      target: { value: '5000' },
    })
    fireEvent.change(screen.getByLabelText('Motivo'), {
      target: { value: 'canceló' },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Guardar salida' }))
    })
    expect(api.registerCashMovement).toHaveBeenCalledWith(
      {
        kind: 'refund',
        amount: 5000,
        reason: 'canceló',
        orderId: 'o1',
        saleId: null,
        method: 'cash',
        toMethod: null,
      },
      'op1',
    )
  })

  it('un pasaje pide la cuenta de destino y no ofrece el origen', async () => {
    renderSheet()
    fireEvent.click(screen.getByRole('radio', { name: 'Pasaje entre cuentas' }))
    fireEvent.change(screen.getByLabelText('Desde la cuenta'), {
      target: { value: 'transfer' },
    })
    const to = screen.getByLabelText('A la cuenta') as HTMLSelectElement
    expect(
      Array.from(to.options).map((o) => o.value),
    ).toEqual(['', 'cash', 'mercadopago', 'uala', 'brubank'])
    expect(screen.queryByLabelText('¿De qué cobro?')).not.toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Monto'), {
      target: { value: '300' },
    })
    fireEvent.change(screen.getByLabelText('Motivo'), {
      target: { value: 'pasé a MP' },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Guardar salida' }))
    })
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Elegí a qué cuenta pasa la plata',
    )
    expect(api.registerCashMovement).not.toHaveBeenCalled()

    fireEvent.change(to, { target: { value: 'mercadopago' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Guardar salida' }))
    })
    expect(api.registerCashMovement).toHaveBeenCalledWith(
      {
        kind: 'transfer',
        amount: 300,
        reason: 'pasé a MP',
        orderId: null,
        saleId: null,
        method: 'transfer',
        toMethod: 'mercadopago',
      },
      'op1',
    )
  })

  it('al cambiar el origen se limpia un destino que quedó igual', () => {
    renderSheet()
    fireEvent.click(screen.getByRole('radio', { name: 'Pasaje entre cuentas' }))
    fireEvent.change(screen.getByLabelText('A la cuenta'), {
      target: { value: 'uala' },
    })
    fireEvent.change(screen.getByLabelText('Desde la cuenta'), {
      target: { value: 'uala' },
    })
    expect((screen.getByLabelText('A la cuenta') as HTMLSelectElement).value).toBe(
      '',
    )
  })

  it('pide motivo y monto válidos', async () => {
    renderSheet()
    fireEvent.change(screen.getByLabelText('Monto'), {
      target: { value: 'abc' },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Guardar salida' }))
    })
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Escribí el monto que sale')
    expect(alert).toHaveTextContent('Escribí el motivo')
    expect(api.registerCashMovement).not.toHaveBeenCalled()
  })
})
```

- [ ] **Step 2: Correr y ver que falla**

Run: `$env:PATH = "C:\Users\nyunes\AppData\Local\nvm\v22.22.3;" + $env:PATH; npx vitest run --exclude ".claude/**" --exclude "node_modules/**" src/features/cash/CashSheets.test.tsx`
Expected: FAIL (las hojas todavía no conocen el medio).

- [ ] **Step 3: Implementar `CashCountSheet`**

En `src/features/cash/CashCountSheet.tsx`, aplicar estos cambios:

1. Reemplazar el import de `./cash` y la interfaz de props:

```tsx
import {
  accountLabel,
  differenceTone,
  type AccountMethod,
  type CashCount,
  type CashExpected,
} from './cash'
import { registerCashCount } from './cash.api'

export interface CashCountSheetProps {
  open: boolean
  method: AccountMethod
  expected: CashExpected | null
  onClose: () => void
  onSaved: () => void
}

// Corte de una cuenta: se cuenta el saldo y el sistema guarda esperado y diferencia.
export default function CashCountSheet({
  open,
  method,
  expected,
  onClose,
  onSaved,
}: CashCountSheetProps) {
```

(esto reemplaza desde la línea `import { differenceTone, ... } from './cash'` hasta el `}: CashCountSheetProps) {` original.)

2. Antes del `return (`, agregar:

```tsx
  const label = accountLabel(method)
  const countedLabel =
    method === 'cash' ? 'Efectivo contado' : `Saldo contado en ${label}`
```

3. En `submit`, cambiar la llamada a:

```tsx
      setSaved(await registerCashCount(n, current?.id ?? null, note, method))
```

4. El título pasa a `Hacer corte · {label}`:

```tsx
            <h2 className="omodal__title">Hacer corte · {label}</h2>
```

5. El texto "justo" y la etiqueta del campo:

```tsx
                {tone === 'ok'
                  ? 'Cierra justo.'
```

```tsx
                <label className="field-label" htmlFor="cash-counted">
                  {countedLabel}
                </label>
```

(El `aria-label="Hacer corte"` del diálogo no cambia.)

- [ ] **Step 4: Implementar `CashOutSheet`**

Reemplazar `src/features/cash/CashOutSheet.tsx` por:

```tsx
import { useEffect, useState, type FormEvent } from 'react'
import Icon from '@/components/Icon'
import { useOperator } from '@/features/operators/operator-context'
import { parseMoney } from '@/features/orders/orderDraft'
import { pesos } from '@/features/sales/sales'
import '@/features/orders/order-modal.css'
import './cash.css'
import {
  ACCOUNT_METHODS,
  MOVEMENT_KIND_LABELS,
  accountLabel,
  type AccountMethod,
  type CashEntry,
  type MovementKind,
} from './cash'
import { registerCashMovement } from './cash.api'

export interface CashOutSheetProps {
  open: boolean
  // Ingresos del período: una devolución puede apuntar a uno de ellos.
  entries: readonly CashEntry[]
  onClose: () => void
  onSaved: () => void
}

const KINDS: MovementKind[] = ['expense', 'withdrawal', 'refund', 'transfer']

// Salida de una cuenta (gasto, retiro, devolución) o pasaje entre cuentas.
export default function CashOutSheet({
  open,
  entries,
  onClose,
  onSaved,
}: CashOutSheetProps) {
  const { current } = useOperator()
  const [kind, setKind] = useState<MovementKind>('expense')
  const [method, setMethod] = useState<AccountMethod>('cash')
  const [toMethod, setToMethod] = useState<AccountMethod | ''>('')
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [ref, setRef] = useState('')
  const [errors, setErrors] = useState<string[]>([])
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setKind('expense')
    setMethod('cash')
    setToMethod('')
    setAmount('')
    setReason('')
    setRef('')
    setErrors([])
  }, [open])

  if (!open) return null

  const refundable = entries.filter((e) => e.source !== 'filament')
  const isTransfer = kind === 'transfer'

  async function submit(e: FormEvent) {
    e.preventDefault()
    const n = parseMoney(amount)
    const errs: string[] = []
    if (n === null || Number.isNaN(n) || n <= 0)
      errs.push('Escribí el monto que sale')
    if (!reason.trim()) errs.push('Escribí el motivo')
    if (isTransfer && !toMethod) errs.push('Elegí a qué cuenta pasa la plata')
    setErrors(errs)
    if (errs.length > 0) return
    const picked =
      kind === 'refund'
        ? refundable.find((x) => `${x.source}:${x.ref_id}` === ref)
        : undefined
    setSaving(true)
    try {
      await registerCashMovement(
        {
          kind,
          amount: n as number,
          reason: reason.trim(),
          orderId: picked?.source === 'order_payment' ? picked.order_id : null,
          saleId: picked?.source === 'sale' ? picked.ref_id : null,
          method,
          toMethod: isTransfer ? (toMethod as AccountMethod) : null,
        },
        current?.id ?? null,
      )
      onSaved()
    } catch (err) {
      setErrors([
        err instanceof Error ? err.message : 'No se pudo guardar la salida.',
      ])
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="omodal"
      role="dialog"
      aria-modal="true"
      aria-label="Salida / pasaje"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose()
      }}
    >
      <button
        type="button"
        className="omodal__scrim"
        aria-label="Cerrar"
        tabIndex={-1}
        onClick={onClose}
      />
      <form
        className="omodal__panel"
        onSubmit={(e) => void submit(e)}
        noValidate
      >
        <header className="omodal__head">
          <div>
            <p className="eyebrow">Caja</p>
            <h2 className="omodal__title">Salida / pasaje</h2>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Cerrar"
            onClick={onClose}
          >
            <Icon name="close" />
          </button>
        </header>

        <div className="omodal__body">
          <section className="omodal__section">
            {!current && (
              <p className="banner banner--error">
                Poné tu PIN para usar la caja
              </p>
            )}
            <fieldset className="cash-kinds">
              <legend className="field-label">Tipo</legend>
              {KINDS.map((k) => (
                <label key={k} className="chip">
                  <input
                    type="radio"
                    name="cash-kind"
                    value={k}
                    checked={kind === k}
                    onChange={() => setKind(k)}
                  />{' '}
                  {MOVEMENT_KIND_LABELS[k]}
                </label>
              ))}
            </fieldset>

            <label className="field-label" htmlFor="cash-method">
              {isTransfer ? 'Desde la cuenta' : 'Medio'}
            </label>
            <select
              id="cash-method"
              className="input"
              value={method}
              onChange={(e) => {
                const v = e.target.value as AccountMethod
                setMethod(v)
                if (toMethod === v) setToMethod('')
              }}
            >
              {ACCOUNT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {accountLabel(m)}
                </option>
              ))}
            </select>

            {isTransfer && (
              <>
                <label className="field-label" htmlFor="cash-to-method">
                  A la cuenta
                </label>
                <select
                  id="cash-to-method"
                  className="input"
                  value={toMethod}
                  onChange={(e) =>
                    setToMethod(e.target.value as AccountMethod | '')
                  }
                >
                  <option value="">Elegí…</option>
                  {ACCOUNT_METHODS.filter((m) => m !== method).map((m) => (
                    <option key={m} value={m}>
                      {accountLabel(m)}
                    </option>
                  ))}
                </select>
              </>
            )}

            {kind === 'refund' && (
              <>
                <label className="field-label" htmlFor="cash-ref">
                  ¿De qué cobro?
                </label>
                <select
                  id="cash-ref"
                  className="input"
                  value={ref}
                  onChange={(e) => setRef(e.target.value)}
                >
                  <option value="">Sin vincular</option>
                  {refundable.map((x) => (
                    <option
                      key={`${x.source}:${x.ref_id}`}
                      value={`${x.source}:${x.ref_id}`}
                    >
                      {x.label} · {pesos(x.amount)}
                    </option>
                  ))}
                </select>
              </>
            )}

            <label className="field-label" htmlFor="cash-amount">
              Monto
            </label>
            <input
              id="cash-amount"
              className="input"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
            <label className="field-label" htmlFor="cash-reason">
              Motivo
            </label>
            <input
              id="cash-reason"
              className="input"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </section>
        </div>

        <footer className="omodal__foot">
          {errors.length > 0 && (
            <ul className="omodal__err" role="alert">
              {errors.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          )}
          <div className="omodal__actions">
            <button type="button" className="btn btn--ghost" onClick={onClose}>
              Cancelar
            </button>
            <button
              type="submit"
              className="btn btn--primary"
              disabled={saving || !current}
            >
              {saving ? 'Guardando…' : 'Guardar salida'}
            </button>
          </div>
        </footer>
      </form>
    </div>
  )
}
```

- [ ] **Step 5: Correr y ver que pasa**

Run: el mismo comando del Step 2.
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/features/cash/CashCountSheet.tsx src/features/cash/CashOutSheet.tsx src/features/cash/CashSheets.test.tsx
git commit -m "feat(caja): hojas de corte por cuenta y de salida / pasaje

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Componentes de la pantalla (tarjetas, cobrado, señas y saldos)

**Files:**
- Create: `src/features/cash/CashAccounts.tsx`
- Create: `src/features/cash/CashBreakdown.tsx`
- Create: `src/features/cash/CashOrders.tsx`
- Modify: `src/features/cash/cash.css`
- Test: `src/features/cash/CashPanels.test.tsx`

**Interfaces:**
- Consumes: `ACCOUNT_METHODS`, `METHOD_BUCKETS`, `accountLabel`, `breakdownByKind`, `differenceTone`, `formatHour`, `outflowsByMethod`, `splitOpenOrders` y los tipos de Task 3; `pesos` de `@/features/sales/sales`.
- Produces:
  - `CashAccounts` (default export) props `{ expected: Record<AccountMethod, CashExpected>; last: Record<AccountMethod, CashCount | null>; onCount: (m: AccountMethod) => void }`. Cada tarjeta es un `article` con `aria-label` = nombre de la cuenta y un botón `aria-label="Hacer corte de <cuenta>"`.
  - `CashBreakdown` (default export) props `{ entries: readonly CashEntry[]; movements: readonly CashMovement[] }`; una `table` con `aria-label="Cobrado por tipo y medio"`.
  - `CashOrders` (default export) props `{ orders: readonly OpenOrder[] }`; dos `section` con `aria-label` "Señas que quedan" y "Saldos por cobrar".

- [ ] **Step 1: Escribir los tests**

`src/features/cash/CashPanels.test.tsx`:

```tsx
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import CashAccounts from './CashAccounts'
import CashBreakdown from './CashBreakdown'
import CashOrders from './CashOrders'
import type {
  AccountMethod,
  CashCount,
  CashEntry,
  CashExpected,
  CashMovement,
  OpenOrder,
} from './cash'

const noCut: CashExpected = {
  expected: 99999999,
  base: 0,
  since: null,
  cash_in: 99999999,
  cash_out: 0,
}
const cut: CashExpected = {
  expected: 13000,
  base: 10000,
  since: '2026-11-19T09:00:00Z',
  cash_in: 5000,
  cash_out: 2000,
}
const expectedAll = (over: Partial<Record<AccountMethod, CashExpected>> = {}) =>
  ({
    cash: noCut,
    transfer: noCut,
    mercadopago: noCut,
    uala: noCut,
    brubank: noCut,
    ...over,
  }) as Record<AccountMethod, CashExpected>
const lastAll = (over: Partial<Record<AccountMethod, CashCount | null>> = {}) =>
  ({
    cash: null,
    transfer: null,
    mercadopago: null,
    uala: null,
    brubank: null,
    ...over,
  }) as Record<AccountMethod, CashCount | null>
const lastCount = (difference: number): CashCount => ({
  id: 'c1',
  at: '2026-11-19T09:00:00Z',
  method: 'cash',
  counted: 10000,
  expected: 10000 - difference,
  difference,
  note: null,
  operator_id: null,
  voided_at: null,
  void_reason: null,
  expected_now: 10000 - difference,
})

describe('CashAccounts', () => {
  it('una tarjeta por cuenta; la que tiene corte muestra lo que debería haber', () => {
    render(
      <CashAccounts
        expected={expectedAll({ cash: cut })}
        last={lastAll({ cash: lastCount(-500) })}
        onCount={() => {}}
      />,
    )
    const cash = screen.getByRole('article', { name: 'Efectivo' })
    expect(within(cash).getByText('$13.000')).toBeInTheDocument()
    expect(within(cash).getByText(/desde el corte de las/)).toHaveTextContent(
      '$10.000',
    )
    expect(within(cash).getByText(/Faltan \$500/)).toBeInTheDocument()
    expect(screen.getAllByRole('article')).toHaveLength(5)
  })

  it('una cuenta sin corte no destaca la cifra histórica', () => {
    render(
      <CashAccounts
        expected={expectedAll()}
        last={lastAll()}
        onCount={() => {}}
      />,
    )
    const t = screen.getByRole('article', { name: 'Transferencia' })
    expect(
      within(t).getByText('Sin corte: contá la cuenta para empezar'),
    ).toBeInTheDocument()
    expect(within(t).queryByText(/99\.999\.999/)).not.toBeInTheDocument()
  })

  it('muestra Justo / Sobran según el último corte', () => {
    render(
      <CashAccounts
        expected={expectedAll({ cash: cut, uala: cut })}
        last={lastAll({ cash: lastCount(0), uala: lastCount(250) })}
        onCount={() => {}}
      />,
    )
    expect(
      within(screen.getByRole('article', { name: 'Efectivo' })).getByText(
        /Justo/,
      ),
    ).toBeInTheDocument()
    expect(
      within(screen.getByRole('article', { name: 'Ualá' })).getByText(
        /Sobran \$250/,
      ),
    ).toBeInTheDocument()
  })

  it('el botón de cada tarjeta avisa qué cuenta se corta', () => {
    const onCount = vi.fn()
    render(
      <CashAccounts
        expected={expectedAll()}
        last={lastAll()}
        onCount={onCount}
      />,
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Hacer corte de Mercado Pago' }),
    )
    expect(onCount).toHaveBeenCalledWith('mercadopago')
  })
})

describe('CashBreakdown', () => {
  const entries: CashEntry[] = [
    {
      at: 'x',
      source: 'order_payment',
      ref_id: 'a',
      order_id: 'o1',
      kind: 'deposit',
      label: 'Seña · Trofeos',
      method: 'cash',
      amount: 5000,
      operator_id: null,
    },
    {
      at: 'x',
      source: 'order_payment',
      ref_id: 'b',
      order_id: 'o1',
      kind: 'balance',
      label: 'Saldo · Trofeos',
      method: 'transfer',
      amount: 700,
      operator_id: null,
    },
    {
      at: 'x',
      source: 'sale',
      ref_id: 'c',
      order_id: null,
      kind: 'counter',
      label: 'Venta · Vaso',
      method: 'transfer',
      amount: 3000,
      operator_id: null,
    },
  ]
  const movements: CashMovement[] = [
    {
      id: 'm1',
      at: 'x',
      kind: 'expense',
      amount: 2000,
      reason: 'cinta',
      order_id: null,
      sale_id: null,
      method: 'cash',
      to_method: null,
      operator_id: null,
      voided_at: null,
      void_reason: null,
    },
  ]

  it('cruza tipo por medio con totales', () => {
    render(<CashBreakdown entries={entries} movements={movements} />)
    const table = screen.getByRole('table', {
      name: 'Cobrado por tipo y medio',
    })
    const row = (name: string) =>
      within(table).getByRole('rowheader', { name }).closest('tr') as HTMLElement
    expect(row('Seña')).toHaveTextContent('$5.000')
    expect(row('Saldo')).toHaveTextContent('$700')
    expect(row('Mostrador')).toHaveTextContent('$3.000')
    expect(row('Total')).toHaveTextContent('$8.700')
    expect(row('Salidas')).toHaveTextContent('$2.000')
  })

  it('no muestra "Cobro sin tipo" si no hay', () => {
    render(<CashBreakdown entries={entries} movements={movements} />)
    expect(screen.queryByText('Cobro sin tipo')).not.toBeInTheDocument()
  })
})

describe('CashOrders', () => {
  const orders: OpenOrder[] = [
    { orderId: 'o7', title: 'Trofeos', status: 'in_queue', paid: 5000, pendingBalance: 5000 },
    { orderId: 'o9', title: 'Llaveros', status: 'delivered', paid: 6000, pendingBalance: 4000 },
  ]

  it('reparte señas que quedan y saldos por cobrar, con link al pedido', () => {
    render(
      <MemoryRouter>
        <CashOrders orders={orders} />
      </MemoryRouter>,
    )
    const deposits = screen.getByRole('region', { name: 'Señas que quedan' })
    // El total es un <p>; el monto del pedido es un <span>, así no se confunden.
    expect(
      within(deposits).getByText('$5.000', { selector: 'p' }),
    ).toBeInTheDocument()
    expect(
      within(deposits).getByRole('link', { name: 'Trofeos' }),
    ).toHaveAttribute('href', '/admin/orders/o7')
    expect(within(deposits).queryByText('Llaveros')).not.toBeInTheDocument()

    const balances = screen.getByRole('region', { name: 'Saldos por cobrar' })
    expect(
      within(balances).getByText('$9.000', { selector: 'p' }),
    ).toBeInTheDocument()
    expect(
      within(balances).getByRole('link', { name: 'Llaveros' }),
    ).toHaveAttribute('href', '/admin/orders/o9')
  })

  it('sin pedidos dice que no hay', () => {
    render(
      <MemoryRouter>
        <CashOrders orders={[]} />
      </MemoryRouter>,
    )
    expect(screen.getAllByText('Ninguno.')).toHaveLength(2)
  })
})
```

- [ ] **Step 2: Correr y ver que falla**

Run: `$env:PATH = "C:\Users\nyunes\AppData\Local\nvm\v22.22.3;" + $env:PATH; npx vitest run --exclude ".claude/**" --exclude "node_modules/**" src/features/cash/CashPanels.test.tsx`
Expected: FAIL, no encuentra los componentes.

- [ ] **Step 3: Implementar `CashAccounts`**

`src/features/cash/CashAccounts.tsx`:

```tsx
import { pesos } from '@/features/sales/sales'
import './cash.css'
import {
  ACCOUNT_METHODS,
  accountLabel,
  differenceTone,
  formatHour,
  type AccountMethod,
  type CashCount,
  type CashExpected,
} from './cash'

export interface CashAccountsProps {
  expected: Record<AccountMethod, CashExpected>
  last: Record<AccountMethod, CashCount | null>
  onCount: (method: AccountMethod) => void
}

// Una tarjeta por cuenta: lo que debería haber, desde qué corte y cómo cerró el último.
export default function CashAccounts({
  expected,
  last,
  onCount,
}: CashAccountsProps) {
  return (
    <section className="cash-accounts" aria-label="Cuentas">
      {ACCOUNT_METHODS.map((m) => {
        const label = accountLabel(m)
        const e = expected[m]
        const l = last[m]
        const tone = l ? differenceTone(l.difference) : null
        return (
          <article key={m} className="cash-account" aria-label={label}>
            <h3 className="cash-account__name">{label}</h3>
            {e.since ? (
              <>
                <p className="cash-account__amount num">{pesos(e.expected)}</p>
                <p className="muted">
                  {`debería haber · desde el corte de las ${formatHour(e.since, true)} (contado ${pesos(e.base)})`}
                </p>
              </>
            ) : (
              <p className="muted">Sin corte: contá la cuenta para empezar</p>
            )}
            {l && tone && (
              <p className={`cash-diff cash-diff--${tone}`}>
                {tone === 'ok'
                  ? 'Último corte: Justo'
                  : tone === 'short'
                    ? `Último corte: Faltan ${pesos(-l.difference)}`
                    : `Último corte: Sobran ${pesos(l.difference)}`}
              </p>
            )}
            <button
              type="button"
              className="btn btn--ghost"
              aria-label={`Hacer corte de ${label}`}
              onClick={() => onCount(m)}
            >
              Hacer corte
            </button>
          </article>
        )
      })}
    </section>
  )
}
```

- [ ] **Step 4: Implementar `CashBreakdown`**

`src/features/cash/CashBreakdown.tsx`:

```tsx
import { pesos } from '@/features/sales/sales'
import './cash.css'
import {
  METHOD_BUCKETS,
  breakdownByKind,
  outflowsByMethod,
  type CashEntry,
  type CashMovement,
} from './cash'

export interface CashBreakdownProps {
  entries: readonly CashEntry[]
  movements: readonly CashMovement[]
}

// Cobrado del período: tipo (seña, saldo, mostrador, filamento) × medio.
export default function CashBreakdown({
  entries,
  movements,
}: CashBreakdownProps) {
  const b = breakdownByKind(entries)
  const out = outflowsByMethod(movements)
  const outTotal = METHOD_BUCKETS.reduce((s, m) => s + out[m.key], 0)
  return (
    <div className="cash-table-wrap">
      <table className="cash-table" aria-label="Cobrado por tipo y medio">
        <thead>
          <tr>
            <th scope="col">Cobrado</th>
            {METHOD_BUCKETS.map((m) => (
              <th key={m.key} scope="col">
                {m.label}
              </th>
            ))}
            <th scope="col">Total</th>
          </tr>
        </thead>
        <tbody>
          {b.rows.map((r) => (
            <tr key={r.key}>
              <th scope="row">{r.label}</th>
              {METHOD_BUCKETS.map((m) => (
                <td key={m.key} className="num">
                  {pesos(r.byMethod[m.key])}
                </td>
              ))}
              <td className="num">{pesos(r.total)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            {METHOD_BUCKETS.map((m) => (
              <td key={m.key} className="num">
                {pesos(b.totals[m.key])}
              </td>
            ))}
            <td className="num">{pesos(b.total)}</td>
          </tr>
          <tr>
            <th scope="row">Salidas</th>
            {METHOD_BUCKETS.map((m) => (
              <td key={m.key} className="num">
                {pesos(out[m.key])}
              </td>
            ))}
            <td className="num">{pesos(outTotal)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
}
```

- [ ] **Step 5: Implementar `CashOrders`**

`src/features/cash/CashOrders.tsx`:

```tsx
import { Link } from 'react-router-dom'
import { pesos } from '@/features/sales/sales'
import './cash.css'
import { splitOpenOrders, type OpenOrder } from './cash'

export interface CashOrdersProps {
  orders: readonly OpenOrder[]
}

// Señas que quedan (plata de pedidos sin entregar) y saldos por cobrar.
export default function CashOrders({ orders }: CashOrdersProps) {
  const s = splitOpenOrders(orders)
  return (
    <div className="cash-orders">
      <section aria-label="Señas que quedan">
        <h3>Señas que quedan</h3>
        <p className="cash-orders__total num">{pesos(s.depositsTotal)}</p>
        <p className="muted">Cobrado en pedidos que todavía no se entregaron</p>
        {s.deposits.length === 0 ? (
          <p className="muted">Ninguno.</p>
        ) : (
          <ul>
            {s.deposits.map((o) => (
              <li key={o.orderId}>
                <Link to={`/admin/orders/${o.orderId}`}>{o.title}</Link>
                <span className="num">{pesos(o.paid)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-label="Saldos por cobrar">
        <h3>Saldos por cobrar</h3>
        <p className="cash-orders__total num">{pesos(s.balancesTotal)}</p>
        <p className="muted">Lo que falta cobrar de pedidos abiertos o entregados</p>
        {s.balances.length === 0 ? (
          <p className="muted">Ninguno.</p>
        ) : (
          <ul>
            {s.balances.map((o) => (
              <li key={o.orderId}>
                <Link to={`/admin/orders/${o.orderId}`}>{o.title}</Link>
                <span className="num">{pesos(o.pendingBalance)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
```

- [ ] **Step 6: Estilos**

En `src/features/cash/cash.css`:

1. **Borrar** las reglas que dejan de usarse: `.cash-now`, `.cash-now__amount` y `.cash-totals` (con su `.cash-totals li`). Dejar `.cash-now__actions`.
2. **Agregar** al final:

```css
.cash-accounts {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 12px;
}
.cash-account {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 14px;
  border: 1px solid var(--line, #ddd);
  border-radius: 12px;
  background: var(--surface, #fff);
}
.cash-account__name {
  margin: 0;
  font-size: 1rem;
}
.cash-account__amount {
  margin: 0;
  font-size: 1.5rem;
  font-weight: 700;
}
.cash-account .cash-diff {
  padding: 6px 10px;
  font-size: 0.9rem;
}

.cash-table-wrap {
  overflow-x: auto;
  margin: 12px 0;
}
.cash-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.9rem;
}
.cash-table th,
.cash-table td {
  padding: 8px 10px;
  text-align: right;
  white-space: nowrap;
  border-bottom: 1px solid var(--line, #eee);
}
.cash-table th:first-child,
.cash-table td:first-child {
  text-align: left;
  position: sticky;
  left: 0;
  background: var(--surface, #fff);
}
.cash-table tfoot th,
.cash-table tfoot td {
  font-weight: 700;
}

.cash-orders {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 12px;
  margin: 12px 0;
}
.cash-orders section {
  padding: 14px;
  border-radius: 12px;
  background: var(--surface-2, #f2f0ec);
}
.cash-orders h3 {
  margin: 0 0 4px;
  font-size: 1rem;
}
.cash-orders__total {
  margin: 0;
  font-size: 1.4rem;
  font-weight: 700;
}
.cash-orders ul {
  list-style: none;
  margin: 8px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.cash-orders li {
  display: flex;
  justify-content: space-between;
  gap: 8px;
}
```

- [ ] **Step 7: Correr y ver que pasa**

Run: el mismo comando del Step 2.
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add src/features/cash/CashAccounts.tsx src/features/cash/CashBreakdown.tsx src/features/cash/CashOrders.tsx src/features/cash/cash.css src/features/cash/CashPanels.test.tsx
git commit -m "feat(caja): tarjetas por cuenta, cobrado tipo × medio y señas/saldos

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Armar la pestaña Caja

**Files:**
- Rewrite: `src/features/cash/CashTab.tsx`
- Rewrite: `src/features/cash/CashTab.test.tsx`

**Interfaces:**
- Consumes: todo `cash.api.ts` (Task 4), `cash.ts` (Task 3), las dos hojas (Task 5), los tres componentes (Task 6), `periodRange`/`PeriodKind` de `@/features/stats/stats`, `useOperator`.
- Produces: `CashTab` (default export, sin props), consumido por `SalesPage` (`?tab=caja`) sin cambios de interfaz.

- [ ] **Step 1: Escribir los tests**

Reemplazar `src/features/cash/CashTab.test.tsx` por:

```tsx
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  listCashEntries: vi.fn(),
  getAllExpected: vi.fn(),
  listCashMovements: vi.fn(),
  listCashCounts: vi.fn(),
  listLastCounts: vi.fn(),
  listOpenOrders: vi.fn(),
  voidCashMovement: vi.fn(),
  voidCashCount: vi.fn(),
  registerCashCount: vi.fn(),
  registerCashMovement: vi.fn(),
}))
vi.mock('./cash.api', () => api)
const op = vi.hoisted(() => ({ isAdmin: true }))
vi.mock('@/features/operators/operator-context', () => ({
  useOperator: () => ({
    current: { id: 'op1' },
    isAdmin: op.isAdmin,
    byId: () => ({ name: 'Nico' }),
  }),
}))

import CashTab from './CashTab'

const now = new Date()
const at = (h: number) =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate(), h).toISOString()

const noCut = { expected: 99999999, base: 0, since: null, cash_in: 99999999, cash_out: 0 }

const mv = (p: Record<string, unknown>) => ({
  id: 'm1',
  at: at(12),
  kind: 'expense',
  amount: 2000,
  reason: 'cinta',
  order_id: null,
  sale_id: null,
  method: 'cash',
  to_method: null,
  operator_id: 'op1',
  voided_at: null,
  void_reason: null,
  ...p,
})

function seed() {
  api.listCashEntries.mockResolvedValue([
    {
      at: at(10),
      source: 'order_payment',
      ref_id: 't1',
      order_id: 'o1',
      kind: 'deposit',
      label: 'Seña · Trofeos',
      method: 'cash',
      amount: 5000,
      operator_id: 'op1',
    },
    {
      at: at(11),
      source: 'sale',
      ref_id: 's1',
      order_id: null,
      kind: 'counter',
      label: 'Venta · Vaso',
      method: 'transfer',
      amount: 3000,
      operator_id: 'op1',
    },
  ])
  api.getAllExpected.mockResolvedValue({
    cash: { expected: 13000, base: 10000, since: at(9), cash_in: 5000, cash_out: 2000 },
    transfer: noCut,
    mercadopago: noCut,
    uala: noCut,
    brubank: noCut,
  })
  api.listCashMovements.mockResolvedValue([
    mv({}),
    mv({ id: 'm2', kind: 'withdrawal', amount: 999, reason: 'error', voided_at: at(13), void_reason: 'mal' }),
    mv({
      id: 'm3',
      kind: 'transfer',
      amount: 300,
      reason: 'pasé a MP',
      method: 'transfer',
      to_method: 'mercadopago',
      at: at(12),
    }),
  ])
  api.listCashCounts.mockResolvedValue([
    {
      id: 'c1',
      at: at(9),
      method: 'cash',
      counted: 10000,
      expected: 10500,
      difference: -500,
      note: null,
      operator_id: 'op1',
      voided_at: null,
      void_reason: null,
      expected_now: 10500,
    },
  ])
  api.listLastCounts.mockResolvedValue({
    cash: null,
    transfer: null,
    mercadopago: null,
    uala: null,
    brubank: null,
  })
  api.listOpenOrders.mockResolvedValue([
    { orderId: 'o9', title: 'Llaveros', status: 'delivered', paid: 6000, pendingBalance: 4000 },
    { orderId: 'o7', title: 'Dados', status: 'in_queue', paid: 5000, pendingBalance: 5000 },
  ])
}

async function renderTab() {
  render(
    <MemoryRouter>
      <CashTab />
    </MemoryRouter>,
  )
  await act(async () => {})
}

describe('CashTab', () => {
  beforeEach(() => {
    for (const f of Object.values(api)) f.mockReset()
    op.isAdmin = true
    seed()
  })

  it('muestra una tarjeta por cuenta con lo que debería haber', async () => {
    await renderTab()
    const cash = screen.getByRole('article', { name: 'Efectivo' })
    expect(within(cash).getByText('$13.000')).toBeInTheDocument()
    expect(within(cash).getByText(/desde el corte de las/)).toHaveTextContent(
      '$10.000',
    )
    expect(
      within(screen.getByRole('article', { name: 'Transferencia' })).getByText(
        'Sin corte: contá la cuenta para empezar',
      ),
    ).toBeInTheDocument()
  })

  it('cruza lo cobrado por tipo y por medio, con las salidas', async () => {
    await renderTab()
    const table = screen.getByRole('table', { name: 'Cobrado por tipo y medio' })
    const row = (name: string) =>
      within(table).getByRole('rowheader', { name }).closest('tr') as HTMLElement
    expect(row('Seña')).toHaveTextContent('$5.000')
    expect(row('Mostrador')).toHaveTextContent('$3.000')
    expect(row('Salidas')).toHaveTextContent('$2.000')
  })

  it('línea de tiempo con ingresos, salidas, pasajes y cortes; anulados ocultos', async () => {
    await renderTab()
    const list = screen.getByRole('list', { name: 'Movimientos' })
    expect(
      within(list).getByRole('link', { name: 'Seña · Trofeos' }),
    ).toHaveAttribute('href', '/admin/orders/o1')
    expect(within(list).getByText(/Gasto · cinta/)).toBeInTheDocument()
    expect(within(list).getByText(/Pasaje entre cuentas · pasé a MP/)).toBeInTheDocument()
    expect(within(list).getByText(/Transferencia → Mercado Pago/)).toBeInTheDocument()
    expect(within(list).queryByText(/Retiro · error/)).not.toBeInTheDocument()
    expect(within(list).getByText(/Faltan \$500/)).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Mostrar anulados'))
    expect(within(list).getByText(/Retiro · error/)).toBeInTheDocument()
  })

  it('filtra la línea de tiempo por medio', async () => {
    await renderTab()
    const list = screen.getByRole('list', { name: 'Movimientos' })
    const chips = screen.getByRole('group', { name: 'Filtrar por medio' })
    fireEvent.click(within(chips).getByRole('button', { name: 'Transferencia' }))
    expect(within(list).queryByText('Seña · Trofeos')).not.toBeInTheDocument()
    expect(within(list).getByText('Venta · Vaso')).toBeInTheDocument()
    expect(within(list).getByText(/Pasaje entre cuentas/)).toBeInTheDocument()
    fireEvent.click(within(chips).getByRole('button', { name: 'Todos' }))
    expect(within(list).getByText('Seña · Trofeos')).toBeInTheDocument()
  })

  it('muestra señas que quedan y saldos por cobrar', async () => {
    await renderTab()
    const deposits = screen.getByRole('region', { name: 'Señas que quedan' })
    expect(
      within(deposits).getByText('$5.000', { selector: 'p' }),
    ).toBeInTheDocument()
    expect(within(deposits).getByRole('link', { name: 'Dados' })).toHaveAttribute(
      'href',
      '/admin/orders/o7',
    )
    const balances = screen.getByRole('region', { name: 'Saldos por cobrar' })
    expect(
      within(balances).getByText('$9.000', { selector: 'p' }),
    ).toBeInTheDocument()
    expect(within(balances).getByRole('link', { name: 'Llaveros' })).toHaveAttribute(
      'href',
      '/admin/orders/o9',
    )
  })

  it('un admin anula una salida con motivo', async () => {
    api.voidCashMovement.mockResolvedValue(undefined)
    await renderTab()
    const row = screen.getByText(/Gasto · cinta/).closest('li') as HTMLElement
    fireEvent.click(within(row).getByRole('button', { name: 'Anular' }))
    fireEvent.change(within(row).getByLabelText('Motivo de la anulación'), {
      target: { value: 'duplicada' },
    })
    await act(async () => {
      fireEvent.click(within(row).getByRole('button', { name: 'Confirmar' }))
    })
    expect(api.voidCashMovement).toHaveBeenCalledWith('m1', 'op1', 'duplicada')
  })

  it('quien no es admin no ve Anular', async () => {
    op.isAdmin = false
    await renderTab()
    expect(
      screen.queryByRole('button', { name: 'Anular' }),
    ).not.toBeInTheDocument()
  })

  it('abre el corte de la cuenta elegida', async () => {
    await renderTab()
    fireEvent.click(
      screen.getByRole('button', { name: 'Hacer corte de Transferencia' }),
    )
    expect(screen.getByRole('dialog', { name: 'Hacer corte' })).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Hacer corte · Transferencia' }),
    ).toBeInTheDocument()
  })

  it('abre la hoja de salida / pasaje', async () => {
    await renderTab()
    fireEvent.click(screen.getByRole('button', { name: 'Salida / pasaje' }))
    expect(
      screen.getByRole('dialog', { name: 'Salida / pasaje' }),
    ).toBeInTheDocument()
  })

  it('muestra el error de carga', async () => {
    api.listCashEntries.mockRejectedValue(new Error('sin conexión'))
    await renderTab()
    expect(screen.getByRole('alert')).toHaveTextContent('sin conexión')
  })
})
```

- [ ] **Step 2: Correr y ver que falla**

Run: `$env:PATH = "C:\Users\nyunes\AppData\Local\nvm\v22.22.3;" + $env:PATH; npx vitest run --exclude ".claude/**" --exclude "node_modules/**" src/features/cash/CashTab.test.tsx`
Expected: FAIL (la pestaña todavía importa `getCashExpected` / `listUnpaidDeliveries`).

- [ ] **Step 3: Implementar `CashTab`**

Reemplazar `src/features/cash/CashTab.tsx` por:

```tsx
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useOperator } from '@/features/operators/operator-context'
import { pesos } from '@/features/sales/sales'
import { periodRange, type PeriodKind } from '@/features/stats/stats'
import {
  PAYMENT_METHOD_LABELS,
  type PaymentMethod,
} from '@/lib/domain-constants'
import CashAccounts from './CashAccounts'
import CashBreakdown from './CashBreakdown'
import CashCountSheet from './CashCountSheet'
import CashOrders from './CashOrders'
import CashOutSheet from './CashOutSheet'
import {
  ACCOUNT_METHODS,
  MOVEMENT_KIND_LABELS,
  accountLabel,
  countChanged,
  differenceTone,
  entryHref,
  filterTimeline,
  formatHour,
  routeLabel,
  timeline,
  type AccountMethod,
  type CashCount,
  type CashEntry,
  type CashExpected,
  type CashMovement,
  type OpenOrder,
} from './cash'
import {
  getAllExpected,
  listCashCounts,
  listCashEntries,
  listCashMovements,
  listLastCounts,
  listOpenOrders,
  voidCashCount,
  voidCashMovement,
} from './cash.api'
import './cash.css'

const PERIODS: { kind: PeriodKind; label: string }[] = [
  { kind: 'today', label: 'Hoy' },
  { kind: 'week', label: 'Semana' },
  { kind: 'custom', label: 'Rango' },
]

function todayIso(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function methodLabel(m: string | null): string {
  return m && m in PAYMENT_METHOD_LABELS
    ? PAYMENT_METHOD_LABELS[m as PaymentMethod]
    : 'Sin medio'
}

interface Data {
  entries: CashEntry[]
  movements: CashMovement[]
  counts: CashCount[]
  expected: Record<AccountMethod, CashExpected>
  last: Record<AccountMethod, CashCount | null>
  openOrders: OpenOrder[]
}

type Sheet = { type: 'count'; method: AccountMethod } | { type: 'out' } | null

// Caja: cuentas con su corte, cobrado por tipo y medio, señas, saldos y movimientos.
export default function CashTab() {
  const { current, isAdmin, byId } = useOperator()
  const [period, setPeriod] = useState<PeriodKind>('today')
  const [custom, setCustom] = useState({ from: todayIso(), to: todayIso() })
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showVoided, setShowVoided] = useState(false)
  const [filter, setFilter] = useState<AccountMethod | 'all'>('all')
  const [sheet, setSheet] = useState<Sheet>(null)

  const range = useMemo(
    () =>
      periodRange(period, new Date(), period === 'custom' ? custom : undefined),
    [period, custom],
  )

  const load = useCallback(() => {
    setError(null)
    Promise.all([
      listCashEntries(range.from, range.to),
      listCashMovements(range.from, range.to),
      listCashCounts(range.from, range.to),
      getAllExpected(),
      listLastCounts(),
      listOpenOrders(),
    ])
      .then(([entries, movements, counts, expected, last, openOrders]) =>
        setData({ entries, movements, counts, expected, last, openOrders }),
      )
      .catch((err) =>
        setError(
          err instanceof Error ? err.message : 'No se pudo cargar la caja.',
        ),
      )
  }, [range])

  useEffect(() => {
    load()
  }, [load])

  const name = (id: string | null) => (id ? (byId(id)?.name ?? null) : null)
  const withDate = period !== 'today'
  const done = () => {
    setSheet(null)
    load()
  }

  return (
    <div className="cash-tab">
      {error && (
        <p className="banner banner--error" role="alert">
          {error}
        </p>
      )}

      {data ? (
        <CashAccounts
          expected={data.expected}
          last={data.last}
          onCount={(method) => setSheet({ type: 'count', method })}
        />
      ) : (
        !error && <p className="muted">Cargando…</p>
      )}
      <div className="cash-now__actions">
        <button
          type="button"
          className="btn btn--primary"
          onClick={() => setSheet({ type: 'out' })}
        >
          Salida / pasaje
        </button>
      </div>

      <div className="chips" role="group" aria-label="Período de caja">
        {PERIODS.map((p) => (
          <button
            key={p.kind}
            type="button"
            className="chip"
            aria-pressed={period === p.kind}
            onClick={() => setPeriod(p.kind)}
          >
            {p.label}
          </button>
        ))}
      </div>
      {period === 'custom' && (
        <div className="sales-filters">
          <input
            type="date"
            className="input"
            aria-label="Desde"
            value={custom.from}
            onChange={(e) =>
              e.target.value &&
              setCustom((c) => ({ ...c, from: e.target.value }))
            }
          />
          <input
            type="date"
            className="input"
            aria-label="Hasta"
            value={custom.to}
            onChange={(e) =>
              e.target.value && setCustom((c) => ({ ...c, to: e.target.value }))
            }
          />
        </div>
      )}

      {data && (
        <>
          <CashBreakdown entries={data.entries} movements={data.movements} />
          <CashOrders orders={data.openOrders} />

          <div className="chips" role="group" aria-label="Filtrar por medio">
            <button
              type="button"
              className="chip"
              aria-pressed={filter === 'all'}
              onClick={() => setFilter('all')}
            >
              Todos
            </button>
            {ACCOUNT_METHODS.map((m) => (
              <button
                key={m}
                type="button"
                className="chip"
                aria-pressed={filter === m}
                onClick={() => setFilter(m)}
              >
                {accountLabel(m)}
              </button>
            ))}
          </div>

          <label>
            <input
              type="checkbox"
              checked={showVoided}
              onChange={(e) => setShowVoided(e.target.checked)}
            />{' '}
            Mostrar anulados
          </label>

          {data.entries.length + data.movements.length + data.counts.length ===
            0 && <p className="muted">No hubo movimientos en este período.</p>}

          <ul className="cash-list" aria-label="Movimientos">
            {filterTimeline(
              timeline(data.entries, data.movements, data.counts, showVoided),
              filter,
            ).map((row) => {
              if (row.type === 'entry') {
                const e = row.entry
                const href = entryHref(e)
                return (
                  <li key={row.key} className="cash-row">
                    <span className="muted">{formatHour(e.at, withDate)}</span>
                    <span>
                      {href ? <Link to={href}>{e.label}</Link> : e.label}
                    </span>
                    <span className="num">{pesos(e.amount)}</span>
                    <span className="cash-row__meta muted">
                      {[methodLabel(e.method), name(e.operator_id)]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </li>
                )
              }
              if (row.type === 'movement') {
                const m = row.movement
                return (
                  <li
                    key={row.key}
                    className={`cash-row cash-row--out${m.voided_at ? ' cash-row--voided' : ''}`}
                  >
                    <span className="muted">{formatHour(m.at, withDate)}</span>
                    <span>{`${MOVEMENT_KIND_LABELS[m.kind]} · ${m.reason}`}</span>
                    <span className="cash-row__amount num">
                      {m.kind === 'transfer'
                        ? pesos(m.amount)
                        : `−${pesos(m.amount)}`}
                    </span>
                    <span className="cash-row__meta muted">
                      {[
                        routeLabel(m),
                        name(m.operator_id),
                        m.voided_at ? `Anulada: ${m.void_reason}` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                    {isAdmin && !m.voided_at && (
                      <VoidControl
                        onConfirm={(reason) =>
                          voidCashMovement(
                            m.id,
                            current?.id ?? null,
                            reason,
                          ).then(load)
                        }
                      />
                    )}
                  </li>
                )
              }
              const c = row.count
              const tone = differenceTone(c.difference)
              return (
                <li
                  key={row.key}
                  className={`cash-row cash-row--count${c.voided_at ? ' cash-row--voided' : ''}`}
                >
                  <span className="muted">{formatHour(c.at, withDate)}</span>
                  <span>
                    <strong>Corte</strong> · {accountLabel(c.method)} · contado{' '}
                    {pesos(c.counted)} · esperado {pesos(c.expected)}
                  </span>
                  <span className={`cash-diff cash-diff--${tone} num`}>
                    {tone === 'ok'
                      ? 'Justo'
                      : tone === 'short'
                        ? `Faltan ${pesos(-c.difference)}`
                        : `Sobran ${pesos(c.difference)}`}
                  </span>
                  <span className="cash-row__meta muted">
                    {[
                      name(c.operator_id),
                      c.note,
                      countChanged(c)
                        ? 'cambió algo antes de este corte'
                        : null,
                      c.voided_at ? `Anulado: ${c.void_reason}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  {isAdmin && !c.voided_at && (
                    <VoidControl
                      onConfirm={(reason) =>
                        voidCashCount(c.id, current?.id ?? null, reason).then(
                          load,
                        )
                      }
                    />
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}

      <CashCountSheet
        open={sheet?.type === 'count'}
        method={sheet?.type === 'count' ? sheet.method : 'cash'}
        expected={
          sheet?.type === 'count' ? (data?.expected[sheet.method] ?? null) : null
        }
        onClose={() => setSheet(null)}
        onSaved={done}
      />
      <CashOutSheet
        open={sheet?.type === 'out'}
        entries={data?.entries ?? []}
        onClose={() => setSheet(null)}
        onSaved={done}
      />
    </div>
  )
}

// "Anular" → motivo → "Confirmar". Solo admin; la base lo vuelve a verificar.
function VoidControl({
  onConfirm,
}: {
  onConfirm: (reason: string) => Promise<unknown>
}) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  if (!open) {
    return (
      <span className="cash-void">
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          onClick={() => setOpen(true)}
        >
          Anular
        </button>
      </span>
    )
  }
  return (
    <span className="cash-void">
      <input
        className="input"
        aria-label="Motivo de la anulación"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <button
        type="button"
        className="btn btn--sm"
        disabled={!reason.trim()}
        onClick={() =>
          onConfirm(reason.trim()).catch((err) =>
            setError(err instanceof Error ? err.message : 'No se pudo anular.'),
          )
        }
      >
        Confirmar
      </button>
      {error && (
        <span className="banner banner--error" role="alert">
          {error}
        </span>
      )}
    </span>
  )
}
```

- [ ] **Step 4: Correr y ver que pasa**

Run: el mismo comando del Step 2.
Expected: PASS.

- [ ] **Step 5: Correr toda la Caja, Ventas y Números, y tipos**

Run: `$env:PATH = "C:\Users\nyunes\AppData\Local\nvm\v22.22.3;" + $env:PATH; npx vitest run --exclude ".claude/**" --exclude "node_modules/**" src/features/cash src/features/sales src/features/stats`
Expected: PASS. (`SalesPage.test.tsx` mockea `CashTab`; los tests de Números usan `listCashEntries` mockeado.)

Run: `$env:PATH = "C:\Users\nyunes\AppData\Local\nvm\v22.22.3;" + $env:PATH; npm run typecheck`
Expected: sin errores.

- [ ] **Step 6: Commit**

```bash
git add src/features/cash/CashTab.tsx src/features/cash/CashTab.test.tsx
git commit -m "feat(caja): pestaña con tarjetas por cuenta, cobrado por tipo, señas y saldos

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Verificación completa, navegador y documentación

**Files:**
- Modify: `CLAUDE.md` (sección "Caja")

- [ ] **Step 1: Suite, tipos y lint**

Run (PowerShell, una línea cada uno):
- `$env:PATH = "C:\Users\nyunes\AppData\Local\nvm\v22.22.3;" + $env:PATH; npx vitest run --exclude ".claude/**" --exclude "node_modules/**"`
- `$env:PATH = "C:\Users\nyunes\AppData\Local\nvm\v22.22.3;" + $env:PATH; npm run typecheck`
- `$env:PATH = "C:\Users\nyunes\AppData\Local\nvm\v22.22.3;" + $env:PATH; npm run lint`

Expected: todo en verde (el lint hoy da 0 errores y unos 297 warnings viejos; no tienen que aparecer warnings nuevos en `src/features/cash`). Si algo falla dos veces seguidas, parar y preguntar.

- [ ] **Step 2: Probar en el navegador**

`preview_start` con `{name: "dev"}` (si el puerto 5173 está ocupado por el servidor del usuario, usar el que asigne). El panel del navegador no comparte la sesión del usuario: pedirle que inicie sesión y ponga su PIN **en el panel** (nunca escribirlos). Ir a `/admin/ventas?tab=caja` y revisar, **sin crear cortes ni salidas** (la base es la real):
- cinco tarjetas; Efectivo con su cifra y las otras "Sin corte: contá la cuenta para empezar";
- tabla "Cobrado por tipo y medio" con las filas Seña, Saldo, Mostrador, Filamento y los totales (probar Hoy y Semana);
- paneles "Señas que quedan" y "Saldos por cobrar" con sus pedidos y links;
- chips de filtro por medio sobre la línea de tiempo;
- la hoja "Hacer corte de <cuenta>" abre con el título de esa cuenta; "Salida / pasaje" abre, y al elegir "Pasaje entre cuentas" aparece "A la cuenta" sin el origen; cerrar sin guardar;
- consola sin errores nuevos (los de `PinPad` por keys repetidas ya existían) y ancho de celular (`resize_window` preset `mobile`, después `desktop`: tarjetas en una columna, tabla con scroll horizontal).
Revisar también Números → Resumen y Caja y filamento. Sacar una captura para el usuario. Detener el servidor que se levantó (`preview_stop`).

Los primeros cortes reales de cada cuenta y las primeras salidas/pasajes quedan para el usuario, **después** de que el front nuevo esté en producción.

- [ ] **Step 3: Documentar en `CLAUDE.md`**

En la sección "Caja (Ventas → pestaña Caja)", reemplazar el tercer punto (el de `cash_expected()`) y el cuarto (la migración) por:

```markdown
- Un corte por cuenta: Efectivo, Transferencia, Mercado Pago, Ualá y Brubank (`other` no se cuadra). `cash_expected(p_at, p_method)` = último corte de ese medio contado + ingresos del medio + pasajes recibidos − salidas del medio (incluye pasajes enviados). Sin cortes de un medio suma todo su histórico: el primer corte de cada cuenta hace de fondo inicial. Cortes en `cash_counts` (guardan la foto de lo esperado, con `method`) y salidas en `cash_movements` (`method`; gasto, retiro, devolución y `transfer` = pasaje entre cuentas, una sola fila con `to_method`). Solo se escriben con `register_cash_*`; anular (`void_cash_*`) es solo admin, con motivo; anular un pasaje revierte las dos puntas.
- `cash_entries` trae `kind` (`deposit`, `balance`, `full`, `payment`, `counter`, `filament`) para el cobrado por tipo × medio. `cash_open_orders()` alimenta "Señas que quedan" (cobrado en pedidos sin entregar) y "Saldos por cobrar".
- Al reemplazar las funciones `register_cash_*` hay que escribir a mano `perform public._require_session(p_operator);` justo después del `begin` (la migración del pase se la inyectó a las anteriores).
- Migraciones `20261214135401_cash_register.sql` y `20261215120000_cash_by_method.sql`; chequeos con rollback en `supabase/checks/cash_checks.sql` (migración original, ya no se puede volver a correr) y `supabase/checks/cash_method_checks.sql` (se manda después del texto de la migración, en una sola llamada). Spec: `docs/superpowers/specs/2026-12-15-caja-por-medio-design.md`.
```

(Si la versión que asignó Supabase difiere de `20261215120000`, usar la real en ese texto.)

- [ ] **Step 4: Commit**

```bash
git add CLAUDE.md
git commit -m "docs: caja por medio en CLAUDE.md

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 5: Cierre**

Usar superpowers:finishing-a-development-branch para decidir PR / merge con el usuario. Recordar tres cosas:
1. Vercel despliega solo al mergear a `master`; la migración y el front nuevo van juntos (la migración ya está aplicada en la base, así que el front nuevo tiene que salir pronto; mientras tanto no se cargan cortes ni salidas de otros medios).
2. Esta rama sale de `feature/operator-session` (`master` no tiene la Caja ni el pase de operador etapa 1): hay que decidir con el usuario cómo se integran las tres ramas (`feature/caja`, `feature/operator-session`, `feature/caja-por-medio`).
3. La etapa 2 del pase de operador (`supabase/pending/operator_session_enforce.sql`) se aplica recién cuando el front nuevo esté en producción.
