# Plazos y cupos

**Fecha:** 2026-12-23
**Estado:** diseño aprobado en conversación; falta la revisión de este documento.

## Problema
Las fechas se prometen sin saber cuánto trabajo hay comprometido. Datos del 16/11 al 23/12:

- Entraron 160 pedidos (sin contar cancelados). De los 131 ya resueltos o vencidos, 43 se atrasaron.
- Con plazo de hasta 3 días se atrasa el 19%; con 4 días o más, el 42%.
- La espera típica antes de imprimir es de unas 110 h; una vez en "Imprimiendo", unas 24 h.
- Lo normal son 3 entregas por día, con picos de 18.

## Objetivo
Al cargar un pedido, sugerir una fecha que se pueda cumplir y avisar si la elegida está
llena, sin hacer más lenta la carga. Después, mostrar qué hay que empezar primero.

## Decisiones tomadas
| Tema | Decisión |
|---|---|
| Unidad | Horas de máquina, no cantidad de pedidos |
| Estimación | Un tamaño aproximado del **pedido completo**, con un toque |
| Día lleno | Avisa y deja guardar |
| Asignar a una impresora | No en esta etapa |

## Datos
### `orders` (columnas nuevas)
- `print_size text null`: `chico`, `mediano`, `grande`, `muy_grande`.
- `print_hours numeric(6,1) null`, mayor que 0: horas reales. Si está, reemplaza al tamaño.
- `machine_group text not null default 'multicolor'`: `multicolor` o `cama_grande`.

### `workshop_capacity` (una sola fila)
| Campo | Valor inicial |
|---|---|
| Máquinas multicolor (P1S, P2S, U1, 3 A1) | 6 |
| Máquinas de cama grande (2 Neptune, Orange Storm) | 3 |
| Uso real | 55% |
| Tope para sugerir fechas | 85% |
| Horas chico / mediano / grande / muy grande | 3 / 8 / 20 / 45 |

Lectura para usuarios autenticados. Se escribe solo por la RPC `set_workshop_capacity`,
que exige administrador con PIN, igual que `set_operator_products`. Sin acceso para `anon`.

## Cálculo
Funciones puras en `src/features/capacity/capacity.ts`; reciben "ahora" como parámetro.

**Horas pendientes de un pedido**
- Horas = `print_hours`, o las del tamaño, o las de Mediano si no tiene ninguno.
- Se multiplican por la parte sin imprimir: `1 − hechas / total` (sin piezas, todo pendiente).
- Valen 0 en posprocesado, terminado, entregado y cancelado.
- No cuentan los pedidos en espera, los flexibles ni los web sin confirmar.

**Impreso para el** = entrega − 1 día, o − 2 si lleva lijado o pintura. Si ya pasó, se
toma hoy: ese trabajo sigue ocupando máquina.

**Capacidad hasta un día** = máquinas × 24 × uso real × días desde ahora hasta el final de
ese día. Hoy cuenta solo por las horas que quedan.

**Ocupación hasta un día** = horas pendientes de los pedidos del mismo tipo de máquina con
"impreso para el" hasta ese día, dividido la capacidad hasta ese día.

**Una fecha entra** si se cumplen las tres:
1. Su "impreso para el" es hoy o después.
2. Desde ahora hasta ese momento hay al menos tantas horas como lleva el pedido. Se supone
   que va en una sola máquina; para lotes repartidos es conservador.
3. Sumando sus horas, la ocupación no pasa el tope ni ese día ni ningún día posterior con
   trabajo comprometido. Así no atrasa lo ya prometido.

**Fecha sugerida** = la primera que entra, de lunes a sábado, dentro de 90 días. Si no hay,
lo dice y no sugiere nada. Al editar un pedido, no se cuenta a sí mismo.

**Empezar antes del** = "impreso para el" menos los días de impresión, contando ese día:
hasta 24 h, el mismo día; 45 h, el día anterior.

### Ejemplo
Multicolor: 6 × 24 × 0,55 = 79,2 h por día; el tope del 85% deja 67,3 h. Si hay 60 h para
imprimir mañana y ahora es medianoche, hasta el final de mañana hay 134,6 h utilizables:
un pedido Grande (20 h) entra, porque suma 80 h.

## Pantallas
**Cargar o editar pedido**
- Cuatro botones de tamaño, dos de tipo de máquina y un campo opcional de horas reales.
- Botón "Sugerida: lunes 4", que completa la fecha. Nunca cambia sola la que ya elegiste.
- Si la fecha no entra: "El jueves está lleno. Primera fecha libre: lunes 4". Si el motivo es
  el tiempo: "No da el tiempo para el jueves". En los dos casos se puede guardar.
- No se avisa en pedidos en espera ni flexibles.

**Semana**
- Barra por día de entrega, de hoy en adelante, con la ocupación hasta el día anterior (para
  hoy, la de hoy). Muestra el tipo de máquina más cargado y el detalle de ambos.
- Verde hasta el tope, amarilla hasta 100%, roja por encima. El porcentaje va también escrito.
- Aviso "N pedidos sin tamaño", con la lista para clasificarlos a un toque cada uno.

**Hoy**
- La cola de "Imprimir" pasa a ordenarse así: urgentes, luego "empezar antes del", y al final
  los flexibles. "Lo próximo" muestra esa fecha.

**Capacidad**
- Un admin la edita desde Semana y confirma con su PIN.

## Errores
- Si no se puede calcular (falla la red o la configuración), el pedido se carga como hoy, sin
  sugerencia, y se muestra "No se pudo calcular la fecha". Nunca bloquea el guardado.
- La sugerencia es orientativa: si dos personas cargan a la vez, pueden ver el mismo cupo.

## Pruebas
- Unitarias: cada regla del cálculo, topes exactos, pedidos vencidos, domingos, cambio de año,
  edición del propio pedido y capacidad en cero.
- De pantalla: sugerir, avisar, guardar igual y seguir funcionando si falla el cálculo.
- Base: migración y permisos en una sola llamada que termina en error, para no dejar nada escrito.

## Puesta en marcha
1. Aplicar la migración **antes** de publicar la app: la app nueva escribe esas columnas. La
   versión actual sigue funcionando con la migración aplicada.
2. Clasificar los pedidos abiertos desde Semana (40 sin terminar al 23/12).
3. A las 2 o 3 semanas, comparar con las horas reales y ajustar tamaños y uso.

## Límites conocidos
- Las horas por tamaño y el 55% son estimaciones, no mediciones.
- Muchos pedidos se terminan sin marcar las piezas impresas. Mientras sigan en "Imprimiendo",
  cuentan con todas sus horas, así que la ocupación puede verse más alta que la real.

## Fuera de esta etapa
Agenda por impresora, reposición de stock del local, recargo por urgencia, recordar el tamaño
por producto y mostrar plazos en la tienda.
