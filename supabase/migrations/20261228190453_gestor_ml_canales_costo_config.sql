-- Gestor MercadoLibre: en qué canales se vende cada producto, costo, comisión de ML, configuración del gestor y
-- avisos automáticos (source_ref). Todo arranca sin cambiar nada de lo publicado.
-- Aplicada en Supabase el 2026-12-28 vía MCP.
alter table public.products
  add column if not exists sell_web boolean not null default true,
  add column if not exists sell_ml boolean not null default true,
  add column if not exists sell_instagram boolean not null default true,
  add column if not exists unit_cost numeric check (unit_cost is null or unit_cost >= 0);

-- Comisión de ML configurable (estimada: se confirma con la cuenta de ML).
alter table public.price_rules
  add column if not exists fee_pct numeric not null default 0,
  add column if not exists fee_fixed numeric not null default 0;
update public.price_rules set fee_pct = 13 where channel = 'ml' and fee_pct = 0;

-- Configuración del gestor (no pasa por el RPC público de la tienda).
create table if not exists public.gestor_config (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.gestor_config enable row level security;
create policy gestor_config_all on public.gestor_config for all to authenticated using (true) with check (true);
insert into public.gestor_config (key, value) values
  ('stock_alert', '{"umbral": 1, "min_vendidos_30d": 2}'),
  ('ml_envio', '{"largo": 25, "ancho": 25, "alto": 25, "peso_g": 500}')
on conflict (key) do nothing;

-- Los avisos automáticos se identifican con source_ref para no repetirse.
alter table public.notices add column if not exists source_ref text;
create unique index if not exists notices_source_ref_open_idx on public.notices (source_ref)
  where source_ref is not null and done_at is null and archived_at is null;
