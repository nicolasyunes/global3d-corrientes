# Agente de impresoras

Lee las Bambu (MQTT local) y la Snapmaker U1 (Moonraker) y manda el estado a
la pantalla Máquinas. Corre en un equipo que esté en la red de las impresoras.
Solo hace conexiones salientes.

## Probar sin impresoras

    npm install
    npm run simular

Muestra una tabla en la consola. No escribe en la base.

## Instalar en el taller

1. Aplicar la migración `*_printer_status.sql`.
2. Crear la clave del agente en el editor SQL de Supabase. Elegí un texto largo
   al azar y guardalo en `AGENT_TOKEN`:

       insert into public.printer_agents (token_hash, name)
       values (encode(extensions.digest('TU_CLAVE', 'sha256'), 'hex'), 'taller');

3. Copiar `.env.example` a `.env` y `printers.example.json` a `printers.json`.
   El `name` tiene que ser igual al de Máquinas.
4. `npm start`

Si una Bambu no conecta, revisar IP y access code antes de tocar Developer Mode.
