-- Pruebas de plazos, placas y máquinas. Mandar junto con la migración en una
-- sola llamada: termina siempre en error, así que no queda nada escrito.
do $$
declare
  v_op uuid; v_admin uuid; v_line uuid; v_red uuid; v_customer uuid;
  v_order uuid; v_plate uuid; v_printer uuid; v_printer2 uuid; v_product uuid;
  v_job public.print_jobs; v_n integer;
begin
  select id into v_op from public.operators where active limit 1;
  assert (select count(*) from public.printers) = 9, 'nueve máquinas';
  assert (select count(*) from public.workshop_capacity) = 1, 'una configuración';

  insert into public.operators (name, initials, role, pin_hash)
  values ('Prueba', 'PR', 'admin', extensions.crypt('0000', extensions.gen_salt('bf')))
  returning id into v_admin;
  begin
    perform public.set_workshop_capacity('{"use_pct":60}', v_admin, '9999');
    raise exception 'aceptó un PIN malo';
  exception when others then
    assert sqlerrm like 'Se necesita%', sqlerrm;
  end;
  perform public.set_workshop_capacity(
    '{"use_pct":60,"open_days":[1,2]}', v_admin, '0000');
  assert (select use_pct = 60 and target_pct = 85 and open_days = '{1,2}'
          from public.workshop_capacity), 'configuración parcial';

  insert into public.filament_lines (brand, name, material)
  values ('PRUEBA', 'PLA', 'PLA') returning id into v_line;
  insert into public.filament_colors (line_id, name, open_grams)
  values (v_line, 'Rojo de prueba', 1000) returning id into v_red;
  insert into public.customers (name) values ('Prueba') returning id into v_customer;
  insert into public.orders (customer_id, product_type, due_date, title)
  values (v_customer, 'other', current_date, 'Pedido de prueba') returning id into v_order;
  insert into public.order_production_tasks
    (order_id, label, color, quantity_total, filament_color_id, grams)
  values (v_order, 'Cuerpo', 'Rojo de prueba', 2, v_red, 100);
  insert into public.order_plates (order_id, file_name, copies, print_seconds, grams, filaments)
  values (v_order, 'a.3mf', 2, 3600, 150, jsonb_build_array(
    jsonb_build_object('type','PLA','color','#ff0000','grams',150,'filament_color_id',v_red)))
  returning id into v_plate;
  select id into v_printer from public.printers where position = 1;
  select id into v_printer2 from public.printers where position = 2;

  select * into v_job from public.start_print_job(v_printer, v_op, v_plate);
  assert v_job.print_seconds = 3600 and v_job.label = 'Pedido de prueba', 'datos de la placa';
  assert (select status from public.orders where id = v_order) = 'printing', 'etapa imprimiendo';
  begin
    perform public.start_print_job(v_printer, v_op, v_plate);
    raise exception 'dos trabajos en una máquina';
  exception when others then
    assert sqlerrm like '%ya está imprimiendo', sqlerrm;
  end;
  perform public.finish_print_job(v_job.id, 'failed', v_op);
  assert (select open_grams from public.filament_colors where id = v_red) = 1000, 'fallar no descuenta';
  assert (select done_copies from public.order_plates where id = v_plate) = 0, 'fallar no avanza';
  assert (select status from public.order_production_tasks where order_id = v_order) = 'pending', 'fallar vuelve a la cola';

  select * into v_job from public.start_print_job(v_printer, v_op, v_plate);
  perform public.start_print_job(v_printer2, v_op, v_plate);
  begin
    perform public.start_print_job(
      (select id from public.printers where position = 3), v_op, v_plate);
    raise exception 'más copias que las pedidas';
  exception when others then
    assert sqlerrm like 'Esa placa ya%', sqlerrm;
  end;
  perform public.finish_print_job(v_job.id, 'ok', v_op);
  begin
    perform public.finish_print_job(v_job.id, 'ok', v_op);
    raise exception 'cerró dos veces';
  exception when others then
    assert sqlerrm like '%ya se cerró', sqlerrm;
  end;
  assert (select status from public.orders where id = v_order) = 'printing', 'falta una copia';
  perform public.finish_print_job(
    (select id from public.print_jobs where printer_id = v_printer2 and ended_at is null), 'ok', v_op);
  assert (select open_grams from public.filament_colors where id = v_red) = 700, 'descuenta una sola vez';
  assert (select quantity_done from public.order_production_tasks where order_id = v_order) = 2, 'piezas impresas';
  assert (select status from public.orders where id = v_order) = 'finished', 'pedido terminado';

  -- Stock para el local.
  insert into public.products (name, base_price, stock_quantity)
  values ('Producto de prueba', 1, 0) returning id into v_product;
  select * into v_job from public.start_print_job(
    v_printer, v_op, null, null, v_product, 'Producto de prueba', 600, 3);
  perform public.finish_print_job(v_job.id, 'ok', v_op);
  assert (select stock_quantity from public.products where id = v_product) = 3, 'suma al stock';

  -- Permisos.
  assert not has_table_privilege('authenticated', 'public.print_jobs', 'insert'), 'print_jobs';
  assert not has_table_privilege('authenticated', 'public.workshop_capacity', 'update'), 'capacidad';
  assert not has_table_privilege('anon', 'public.order_plates', 'select'), 'anon placas';
  assert not has_table_privilege('anon', 'public.printers', 'select'), 'anon máquinas';
  assert not has_function_privilege('anon',
    'public.finish_print_job(uuid,text,uuid)', 'execute'), 'anon función';

  raise exception 'CHECKS OK (rollback)';
end;
$$;
