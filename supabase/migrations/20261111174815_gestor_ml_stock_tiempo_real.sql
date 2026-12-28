-- Gestor MercadoLibre: aviso a la edge function ml-stock-sync cuando cambia stock, precio o estado de un producto.
-- Aplicada en Supabase el 2026-11-11 vía MCP. (ml_push_product y el trigger de products se reemplazan en
-- 20261228192623_gestor_ml_push_interruptores.sql; la función no modifica ML salvo que los interruptores lo permitan.)
alter table public.ml_auth add column if not exists hook_secret text;
insert into public.ml_auth (id) values (1) on conflict (id) do nothing;
update public.ml_auth
   set hook_secret = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
 where id = 1 and hook_secret is null;

create or replace function public.ml_push_product(p_product uuid) returns void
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
    body := jsonb_build_object('product_id', p_product));
exception when others then
  null;
end; $$;
revoke all on function public.ml_push_product(uuid) from public, anon, authenticated;

create or replace function public.trg_ml_push_product() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.ml_push_product(coalesce(new.id, old.id));
  return null;
end; $$;

create or replace function public.trg_ml_push_product_price() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(new.channel, old.channel) = 'ml' then
    perform public.ml_push_product(coalesce(new.product_id, old.product_id));
  end if;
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

drop trigger if exists trg_product_prices_ml_push on public.product_prices;
create trigger trg_product_prices_ml_push
  after insert or update or delete on public.product_prices
  for each row execute function public.trg_ml_push_product_price();
