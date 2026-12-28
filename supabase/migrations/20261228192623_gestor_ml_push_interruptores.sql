-- Gestor MercadoLibre: la actualización automática de ML queda APAGADA por defecto (gestor_config.ml_auto):
-- el dueño decidió no modificar ML sin aprobar los precios. Marcar o desmarcar "vender en ML" en un producto
-- siempre se aplica (el aviso viaja con forzar = true).
-- Aplicada en Supabase el 2026-12-28 vía MCP.
insert into public.gestor_config (key, value) values ('ml_auto', '{"stock": false, "precio": false}')
on conflict (key) do nothing;

drop function if exists public.ml_push_product(uuid);
create or replace function public.ml_push_product(p_product uuid, p_force boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare v_secret text;
begin
  if not exists (select 1 from public.ml_listings where product_id = p_product and status <> 'closed') then
    return;
  end if;
  select hook_secret into v_secret from public.ml_auth where id = 1;
  if v_secret is null then return; end if;
  perform net.http_post(
    url := 'https://bukjmleercxlxbexekos.supabase.co/functions/v1/ml-stock-sync',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-hook-secret', v_secret),
    body := jsonb_build_object('product_id', p_product, 'forzar', p_force));
exception when others then
  null;
end; $$;
revoke all on function public.ml_push_product(uuid, boolean) from public, anon, authenticated;

create or replace function public.trg_ml_push_product_channel() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.ml_push_product(new.id, true);
  return null;
end; $$;

drop trigger if exists trg_products_ml_push on public.products;
create trigger trg_products_ml_push
  after update of stock_quantity, active, base_price on public.products
  for each row
  when (old.stock_quantity is distinct from new.stock_quantity
        or old.active is distinct from new.active
        or old.base_price is distinct from new.base_price)
  execute function public.trg_ml_push_product();

drop trigger if exists trg_products_ml_push_channel on public.products;
create trigger trg_products_ml_push_channel
  after update of sell_ml on public.products
  for each row
  when (old.sell_ml is distinct from new.sell_ml)
  execute function public.trg_ml_push_product_channel();
