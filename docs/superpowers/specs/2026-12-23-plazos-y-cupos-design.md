# Plazos y cupos (etapa 1)

**Fecha:** 2026-12-23
**Estado:** implementado.

**Cambios al implementar**
- La cantidad de máquinas sale de las activas en `printers`, no de `workshop_capacity`.
- `workshop_capacity` guarda también el horario con gente (lunes a sábado de 9 a 21).
- El avance de un pedido usa lo más adelantado entre piezas y copias de placas impresas.
- Los gramos por placa ya se descuentan con "Salió bien" (etapa 2).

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
| Horas reales | Se leen del archivo laminado; a mano como alternativa |
| Asignar a una impresora | Etapa 2 |

## Datos
### `orders` (columnas nuevas)
- `print_size text null`: `chico`, `mediano`, `grande`, `muy_grande`.
- `print_hours numeric(6,1) null`, mayor que 0: horas reales. Si está, reemplaza al tamaño.
- `machine_group text not null default 'multicolor'`: `multicolor` o `cama_grande`.
- `plates_complete boolean not null default true`: falso si todavía falta laminar parte del pedido.

### `order_plates` (tabla nueva)
Una fila por placa laminada del pedido. La etapa 2 las usa como trabajos a asignar.
- `order_id` (se borra con el pedido), `file_name`, `plate_index`, `position`.
- `copies integer`, 1 por defecto: cuántas veces se imprime esa placa.
- `print_seconds integer` y `grams numeric`, por copia; `printer_model text null`.
- `filaments jsonb`: lista de `{type, color, grams, filament_color_id}`: material, color en
  hexadecimal y gramos del archivo, más el filamento del catálogo elegido (puede ser null).
- `thumbnail_path text null`, en el bucket `order-images`; `created_by` (operador).

Lectura y escritura para usuarios autenticados, como `order_images`. Sin acceso para `anon`.
El archivo original **no se sube**: se lee en el navegador y se guardan solo estos datos.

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

## Lectura del archivo laminado
Módulo `src/features/capacity/slicedFile.ts`, sin dependencias nuevas.

**3MF (Bambu Studio, Orca).** Es un ZIP. Se leen `Metadata/slice_info.config` (XML) y las
miniaturas `Metadata/plate_N.png`, sin descomprimir el resto. Por placa:
`prediction` (segundos), `weight` (gramos), `printer_model_id` y cada `filament` con
`type`, `color` y `used_g`.

**G-code.** Se leen solo el principio y el final: `estimated printing time`,
`filament used [g]`, `filament_type`, `filament_colour` y `printer_model`. Una sola placa, sin
miniatura.

Comprobado el 23/12 con archivos del taller: 50 de 258 3MF están laminados y traen los datos;
los 3 G-code también.

**Qué completa**
- Lista las placas con foto, horas, gramos y colores. Se ajustan las copias o se quita una.
- `print_hours` = suma de horas × copias. Se puede corregir a mano, y un valor corregido a
  mano no se pisa al cambiar las placas: se ofrece "Usar X h del archivo".
- Casilla "Falta laminar algo" (`plates_complete`): recuerda corregir las horas a mano y marca la
  previsión de ese pedido como incompleta.
- Tipo de máquina: `cama_grande` si el modelo es Neptune 4 Max u Orange Storm; `multicolor` si
  es Bambu o Snapmaker. Con un modelo desconocido no cambia nada.
- Gramos por pieza: solo si el pedido tiene una única pieza y se usa un solo filamento. Se
  ofrece cargar gramos totales ÷ cantidad con `set_piece_grams`. En los demás casos se
  muestran, sin asignarlos: una placa puede mezclar piezas.
- Color: por cada color del archivo se elige qué filamento del catálogo se va a usar. Se propone
  el más parecido del mismo material y se confirma con un toque; no se da por elegido solo,
  porque el laminador muchas veces trae el color por defecto. No se escribe en la pieza.

En un pedido nuevo las placas quedan en el borrador y se guardan después de crearlo.

**Links de MakerWorld.** No se abren ni se descargan desde el admin: el sitio rechazó el acceso
automático (403 el 23/12) y no encontramos una API pública oficial. El link se guarda como referencia, igual que hoy.
Se abre en Bambu Studio, se lamina, se guarda y se suelta el archivo.

**Mensajes**
- 3MF sin laminar: "Este archivo no está laminado. Laminalo, guardalo de nuevo y volvé a
  soltarlo". El tamaño aproximado sigue disponible.
- Archivo dañado o de otro tipo: "No se pudo leer este archivo".
- Si falla guardar las placas, el pedido queda guardado y se avisa, como con la seña.

## Previsión de filamento
Amplía la vista Proyección que ya existe; no crea otra.

- Un pedido **con placas** aporta gramos × copias × parte sin imprimir, por filamento. Sus
  piezas no se suman además, para no contar dos veces.
- Un pedido **sin placas** sigue como hoy, con los gramos cargados por pieza.
- Un color del archivo sin filamento elegido va a "Sin asignar", con sus gramos a la vista.
- Se mantienen el margen por fallas (10%), el tratamiento de "en espera" y la lista de compra.
- Filtro nuevo por entrega: próximos 7 días, 14 días o todo. Los atrasados entran siempre.
- Los pedidos con `plates_complete` en falso o sin ningún peso se listan como "Previsión
  incompleta", para que el total no parezca exacto cuando no lo es.

**Al cargar el pedido**, debajo de cada color: "Usa 320 g · quedan 600 g libres" o "Faltan 200 g:
comprar 1 bobina". "Libres" es lo que hay menos lo que ya necesitan los otros pedidos.

El descuento de bobinas abiertas no cambia en esta etapa: sigue saliendo de los gramos por
pieza. En pedidos con placas que mezclan piezas o colores, los gramos abiertos se corrigen a mano
hasta que la etapa 2 los descuente con "Salió bien".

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
- "Soltá el archivo laminado" o elegirlo: completa horas y tipo de máquina.
- Cuatro botones de tamaño, dos de tipo de máquina y un campo opcional de horas reales.
- Lo mismo se puede hacer después, al editar el pedido, cuando ya esté diseñado.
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
- Lector: 3MF de una y varias placas, sin laminar, dañado, sin miniatura; G-code con días, horas
  y varios filamentos. Los archivos de prueba se generan en el test, sin subir modelos de clientes.
- Previsión: con y sin placas, sin contar dos veces, copias, avance parcial, color sin asignar y
  filtro por fecha.
- De pantalla: soltar un archivo, sugerir, avisar, guardar igual y seguir funcionando si falla el cálculo.
- Base: migración y permisos en una sola llamada que termina en error, para no dejar nada escrito.

## Puesta en marcha
1. Aplicar la migración **antes** de publicar la app: la app nueva escribe esos datos. La
   versión actual sigue funcionando con la migración aplicada.
2. Clasificar los pedidos abiertos desde Semana (40 sin terminar al 23/12).
3. A las 2 o 3 semanas, comparar con las horas reales y ajustar tamaños y uso.

## Límites conocidos
- Las horas por tamaño y el 55% son estimaciones, no mediciones.
- Muchos pedidos se terminan sin marcar las piezas impresas. Mientras sigan en "Imprimiendo",
  cuentan con todas sus horas, así que la ocupación puede verse más alta que la real.

- Horas y gramos del laminador también son estimaciones.

## Etapa 2 (`2026-12-23-maquinas-design.md`)
- Pantalla "Máquinas": qué imprime cada una, cuándo termina y qué colores tiene puestos.
- "¿Qué pongo ahora?": hasta tres opciones con el motivo, según máquina compatible, filamento
  disponible, fecha, horario con gente para sacar la pieza y cambios de color.
- Modo noche, relleno con productos sin stock y registro "Salió bien" / "Falló".

## Fuera de alcance
Descargar modelos desde un link, leer el estado directo de las impresoras, contratar un programa de granja, recargo por urgencia,
recordar el tamaño por producto y mostrar plazos en la tienda.
