-- Pruebas de la proyección de filamento. Crea datos, verifica y deshace todo.
-- Correr con la migración aplicada: falla en el primer assert que no se cumpla.
begin;

do $$
declare
  v_line uuid;
  v_red uuid;
  v_customer uuid;
  v_order uuid;
  v_item uuid;
  v_task uuid;
  v_other uuid;
  v_grams numeric;
  v_open integer;
  v_n integer;
begin
  assert public.g3d_color_name('  ROJA  ') = 'rojo', 'femenino';
  assert public.g3d_color_name('Negro') = 'negro', 'sin cambios';
  assert public.g3d_color_name('Rosa') = 'rosa', 'rosa no es roso';

  insert into public.filament_lines (brand, name, material)
  values ('PRUEBA', 'PLA', 'PLA') returning id into v_line;
  insert into public.filament_colors (line_id, name)
  values (v_line, 'Rojo de prueba') returning id into v_red;
  perform public.move_filament(v_red, false, 3, 'purchase', null);

  -- Sacar a producción abre una bobina de 1 kg.
  perform public.take_filament(v_red, false, 1, 'used', null);
  select open_grams into v_open from public.filament_colors where id = v_red;
  assert v_open = 1000, format('bobina abierta: %s', v_open);

  insert into public.customers (name) values ('Prueba') returning id into v_customer;
  insert into public.orders (customer_id, product_type, due_date)
  values (v_customer, 'other', current_date) returning id into v_order;
  insert into public.order_items (order_id, product_type, description, quantity)
  values (v_order, 'other', 'Vaso Prueba', 10) returning id into v_item;
  insert into public.order_production_tasks
    (order_id, order_item_id, label, color, quantity_total, filament_color_id)
  values (v_order, v_item, 'Cabeza', 'Rojo de prueba', 10, v_red)
  returning id into v_task;

  -- El peso se recuerda y alcanza a la pieza, sin tocar la etapa.
  update public.orders set status = 'in_queue' where id = v_order;
  select public.set_piece_grams(v_task, 25, null) into v_n;
  assert v_n = 1, format('piezas pesadas: %s', v_n);
  select grams into v_grams from public.order_production_tasks where id = v_task;
  assert v_grams = 25, 'gramos en la pieza';
  assert (select status from public.orders where id = v_order) = 'in_queue',
    'cargar el peso no cambia la etapa';

  -- Una pieza nueva del mismo producto y nombre lo toma sola.
  insert into public.order_production_tasks
    (order_id, order_item_id, label, color, quantity_total)
  values (v_order, v_item, ' CABEZA ', 'rojo de prueba', 4)
  returning id, grams into v_other, v_grams;
  assert v_grams = 25, format('peso heredado: %s', v_grams);

  -- Imprimir descuenta; desmarcar devuelve.
  perform public.increment_task(v_task, 4, null);
  select open_grams into v_open from public.filament_colors where id = v_red;
  assert v_open = 900, format('consumo: %s', v_open);
  perform public.increment_task(v_task, -1, null);
  select open_grams into v_open from public.filament_colors where id = v_red;
  assert v_open = 925, format('devolución: %s', v_open);
  update public.order_production_tasks set status = 'done' where id = v_task;
  select open_grams into v_open from public.filament_colors where id = v_red;
  assert v_open = 750, format('pieza terminada: %s', v_open);

  -- Color escrito a mano: descuenta del PLA con ese nombre.
  perform public.increment_task(v_other, 2, null);
  select open_grams into v_open from public.filament_colors where id = v_red;
  assert v_open = 700, format('color a mano: %s', v_open);

  -- Cambiar otra cosa de la pieza no descuenta de nuevo.
  update public.order_production_tasks set label = 'Cabeza' where id = v_other;
  select open_grams into v_open from public.filament_colors where id = v_red;
  assert v_open = 700, format('sin doble descuento: %s', v_open);

  -- Corrección a mano, con registro.
  perform public.set_open_filament(v_red, 420, null);
  select open_grams into v_open from public.filament_colors where id = v_red;
  assert v_open = 420, 'peso a mano';
  select count(*) into v_n from public.filament_log
    where line_label = 'PRUEBA PLA' and kind = 'open_weighed';
  assert v_n = 1, 'registro del pesaje';

  -- Borrar el peso.
  perform public.set_piece_grams(v_task, null, null);
  select count(*) into v_n from public.piece_weights
    where item_key = 'vaso prueba';
  assert v_n = 0, 'peso borrado';

  begin
    perform public.set_piece_grams(v_task, -5, null);
    raise exception 'aceptó un peso negativo';
  exception when others then
    assert sqlerrm like 'El peso%', sqlerrm;
  end;
  begin
    perform public.set_open_filament(v_red, -1, null);
    raise exception 'aceptó gramos negativos';
  exception when others then
    assert sqlerrm like 'Los gramos%', sqlerrm;
  end;
end;
$$;

-- La cuenta del taller usa las funciones pero no escribe directo.
set local role authenticated;
do $$
begin
  begin
    insert into public.piece_weights (item_key, label_key, grams) values ('a', 'b', 1);
    raise exception 'pudo escribir piece_weights';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.filament_colors set open_grams = 9999;
    raise exception 'pudo escribir open_grams';
  exception when insufficient_privilege then null;
  end;
end;
$$;

rollback;
