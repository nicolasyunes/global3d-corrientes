-- Clave de la dirección del feed de productos para Meta (Instagram / WhatsApp). La función meta-feed la compara.
-- Aplicada en Supabase el 2026-12-29 vía MCP. (El valor se genera al aplicar; no se guarda en el repo.)
insert into public.gestor_config (key, value)
values ('meta_feed', jsonb_build_object('token', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')))
on conflict (key) do nothing;
