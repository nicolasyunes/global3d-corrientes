-- Verificación de la caja por medio.
-- Se corre en UNA sola llamada: primero el texto completo de
-- supabase/migrations/20261215130002_cash_by_method.sql y a continuación este bloque.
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
    where c.id = v_t1.id and c.method = 'transfer' and round(c.expected_now, 2) = c.expected;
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
