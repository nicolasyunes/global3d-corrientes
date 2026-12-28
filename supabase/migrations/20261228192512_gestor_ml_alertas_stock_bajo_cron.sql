-- Gestor MercadoLibre: corre la alerta de stock bajo todos los días a las 9:00 (hora de Argentina).
-- Aplicada en Supabase el 2026-12-28 vía MCP.
select cron.schedule('low-stock-check', '0 12 * * *', 'select public.check_low_stock();');
