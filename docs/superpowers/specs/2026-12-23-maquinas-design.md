# Máquinas (etapa 2 de plazos y cupos)

**Fecha:** 2026-12-23
**Estado:** implementado. Sigue a `2026-12-23-plazos-y-cupos-design.md`.

## Qué hace
Pantalla `/admin/maquinas`: qué imprime cada impresora, cuándo termina, qué colores tiene
puestos y hasta tres opciones de qué poner en las libres, con el motivo. Todo es opcional: si
no se marcan los trabajos, el resto del admin funciona igual.

## Datos
- `printers`: las 9 máquinas, con tipo, colores puestos (`loaded`) y `active`. Las activas son
  las que cuentan para la capacidad.
- `print_jobs`: un trabajo por vez en cada máquina. Se escribe solo con `start_print_job` y
  `finish_print_job`.
- `order_plates.done_copies`: copias ya impresas de cada placa.
- `workshop_capacity.open_*`: horario con gente. Arranca de lunes a sábado de 9 a 21; se
  edita en Semana → Capacidad.

## Recomendación (`src/features/machines/recommend.ts`, pura)
- **Trabajos:** uno por placa con copias pendientes. Sin placas, el pedido entero con sus horas
  pendientes. Los pedidos en espera no entran.
- **Se descartan** los de otro tipo de máquina y los que no tienen filamento suficiente; estos
  últimos se listan aparte.
- **Orden:** urgentes, los que hay que empezar hoy, los que tienen fecha, los flexibles y el
  relleno. En cada grupo: menos tiempo parada hasta que haya gente, menos cambios de color y
  fecha más cercana.
- **De día**, los trabajos de 8 h o más sin apuro pasan al final de su grupo.
- **De noche** se calcula desde la hora de cierre. Se activa solo cuando faltan 3 h o menos
  para cerrar, y se puede cambiar a mano.
- El mismo trabajo no aparece primero en dos máquinas, salvo que tenga varias copias.

## Al terminar
- **Salió bien:** descuenta el filamento elegido, suma la copia y, cuando están todas, marca las
  piezas como impresas. Un producto para el local suma al stock.
- **Falló:** queda registrado y el trabajo vuelve a la cola, sin descontar filamento.
- **Quitar:** vuelve a la cola sin contar como falla.

Un pedido impreso por placa no descuenta otra vez por gramos de pieza.

## Relleno para el local
Productos activos sin stock que se vendieron en los últimos 60 días, los más vendidos
primero. El tiempo sale de la última vez que se imprimieron desde esta pantalla; la primera
vez se carga con "Poner otra cosa".

## ¿Alcanzan las máquinas?
Compara el tiempo impreso real de los últimos 14 días con el uso configurado. Necesita al
menos 3 días de trabajos marcados.

## Límites
- No se conecta con las impresoras: el fin es el estimado del laminador.
- Un pedido sin archivo se ofrece entero, con las horas aproximadas de su tamaño.
- Los gramos perdidos en una falla se corrigen a mano en Filamentos.
- Los colores puestos se anotan con lo último que se imprimió; se pueden corregir.
