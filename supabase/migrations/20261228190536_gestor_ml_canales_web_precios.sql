-- Gestor MercadoLibre: la tienda web respeta products.sell_web, la vista de precios suma el costo y el
-- descuento de efectivo de la web sale de price_rules.efectivo (una sola fuente).
-- Aplicada en Supabase el 2026-12-28 vía MCP.

-- shop_catalog se modifica sobre la versión vigente (no pisa otros cambios).
do $$
declare d text;
begin
  d := pg_get_functiondef('public.shop_catalog'::regproc);
  if position('p.sell_web' in d) > 0 then
    return;
  end if;
  if position('fp.family_id = f.id and p.active' in d) = 0 then
    raise exception 'shop_catalog cambió: revisar a mano antes de filtrar por sell_web';
  end if;
  execute replace(d, 'fp.family_id = f.id and p.active', 'fp.family_id = f.id and p.active and p.sell_web');
end $$;

drop trigger if exists trg_products_ml_push on public.products;
create trigger trg_products_ml_push
  after update of stock_quantity, active, base_price, sell_ml on public.products
  for each row
  when (old.stock_quantity is distinct from new.stock_quantity
        or old.active is distinct from new.active
        or old.base_price is distinct from new.base_price
        or old.sell_ml is distinct from new.sell_ml)
  execute function public.trg_ml_push_product();

create or replace view public.v_product_prices with (security_invoker = true) as
select p.id as product_id, p.name, p.base_price as price_web,
  coalesce(pe.price, ceil((p.base_price*(1+re.markup_pct/100)+re.fixed_add)/nullif(re.round_to,0))*re.round_to) as price_efectivo,
  coalesce(pm.price, ceil((p.base_price*(1+rm.markup_pct/100)+rm.fixed_add)/nullif(rm.round_to,0))*rm.round_to) as price_ml,
  (pe.price is not null) as efectivo_manual,
  (pm.price is not null) as ml_manual,
  p.unit_cost
from public.products p
cross join (select * from public.price_rules where channel='efectivo') re
cross join (select * from public.price_rules where channel='ml') rm
left join public.product_prices pe on pe.product_id=p.id and pe.channel='efectivo'
left join public.product_prices pm on pm.product_id=p.id and pm.channel='ml';

create or replace function public.sync_cash_discount() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.channel = 'efectivo' then
    insert into public.shop_settings (key, value)
    values ('descuento_efectivo', jsonb_build_object('porcentaje', greatest(-new.markup_pct, 0)))
    on conflict (key) do update set value = excluded.value;
  end if;
  return null;
end; $$;
drop trigger if exists trg_price_rules_cash_discount on public.price_rules;
create trigger trg_price_rules_cash_discount
  after insert or update of markup_pct on public.price_rules
  for each row execute function public.sync_cash_discount();
update public.price_rules set markup_pct = markup_pct where channel = 'efectivo';
