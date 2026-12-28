-- Gestor MercadoLibre: alerta de stock bajo. Crea un aviso en "Avisos y tareas" por cada producto activo que
-- se vende seguido (umbral y mínimo en gestor_config.stock_alert) y se está quedando sin stock. Una vez por
-- semana como máximo por producto; no incluye familias "a pedido".
-- Aplicada en Supabase el 2026-12-28 vía MCP.
create or replace function public.check_low_stock() returns integer
language plpgsql security definer set search_path = '' as $$
declare cfg jsonb; v_umbral int; v_min int; r record; n int := 0; v_ins int;
begin
  select value into cfg from public.gestor_config where key = 'stock_alert';
  v_umbral := coalesce((cfg->>'umbral')::int, 1);
  v_min := coalesce((cfg->>'min_vendidos_30d')::int, 2);
  for r in
    select p.id, p.name, coalesce(p.stock_quantity, 0) as stock, sum(si.quantity)::int as vendidos
      from public.products p
      join public.sale_items si on si.product_id = p.id
      join public.sales s on s.id = si.sale_id and s.voided_at is null and s.sold_at > now() - interval '30 days'
     where p.active and coalesce(p.stock_quantity, 0) <= v_umbral
       and not exists (select 1 from public.shop_family_products fp
                       join public.shop_families f on f.id = fp.family_id
                      where fp.product_id = p.id and f.sale_mode = 'a_pedido')
     group by p.id, p.name, p.stock_quantity
    having sum(si.quantity) >= v_min
  loop
    continue when exists (select 1 from public.notices where source_ref = 'stock-bajo:' || r.id
                           and created_at > now() - interval '7 days');
    insert into public.notices (kind, body, sector, priority, source_ref)
    values ('task',
            'Imprimir "' || r.name || '": ' || case when r.stock <= 0 then 'sin stock' else 'queda ' || r.stock end
              || ' (vendiste ' || r.vendidos || ' en 30 días)',
            'taller', 'media', 'stock-bajo:' || r.id)
    on conflict (source_ref) where source_ref is not null and done_at is null and archived_at is null do nothing;
    get diagnostics v_ins = row_count;
    n := n + v_ins;
  end loop;
  return n;
end; $$;
revoke all on function public.check_low_stock() from public, anon, authenticated;
grant execute on function public.check_low_stock() to service_role;
