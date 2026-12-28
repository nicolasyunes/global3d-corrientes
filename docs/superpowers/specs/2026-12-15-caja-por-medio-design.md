# Caja por medio — diseño

Fecha: 2026-12-15 · Estado: aprobado en chat, pendiente de revisión escrita

Continúa `2026-11-19-caja-design.md` (la Caja de efectivo ya implementada). Ese spec dejó fuera "cuentas (saldo por banco / MP)" y decía que los medios que no son efectivo "no se cuentan en el corte". Este spec revierte esas dos decisiones.

## Problema

La Caja de hoy cuadra una sola cosa: el efectivo. Las transferencias, Mercado Pago, Ualá y Brubank aparecen como totales sueltos, sin "debería haber", sin corte y sin diferencia. Tampoco se ve cuánta plata de señas hay en pedidos sin entregar ni cuánto falta cobrar. Al cerrar el día no hay un lugar que responda:

1. ¿Cada cuenta tiene lo que debería tener?
2. ¿Cuánto cobré hoy, de qué tipo (seña, saldo, mostrador, filamento) y por qué medio?
3. ¿Cuánta de la plata que tengo es de trabajos todavía no entregados (señas que quedan)?
4. ¿Cuánto me falta cobrar (saldos por cobrar)?

## Decisiones tomadas

| Tema | Decisión |
|---|---|
| Enfoque | Un corte por medio: se generaliza el modelo actual con una columna `method`, sin entidades nuevas de cuenta |
| Medios que se cuadran | `cash`, `transfer`, `mercadopago`, `uala`, `brubank`. `other` no es una cuenta: queda solo en el tablero |
| Cómo se cuadra una cuenta | Contra el **saldo de la cuenta**, igual que el efectivo: esperado continuo = último corte contado + lo que entró − lo que salió |
| Salidas | Cada salida tiene medio (de qué cuenta sale). Tipos: `expense`, `withdrawal`, `refund` y el nuevo `transfer` (pasaje entre cuentas) |
| Pasaje entre cuentas | **Una sola fila**: `method` = origen, `to_method` = destino. Resta en el origen y suma en el destino. Anularla anula las dos puntas |
| Primer corte de cada medio | Hace de fondo inicial de esa cuenta, igual que en el efectivo |
| Datos ya cargados | Quedan como `cash` (default). No se migra nada a mano |
| Señas que quedan / saldos por cobrar | Solo lecturas sobre los pedidos; sin tablas nuevas |
| Permisos | Sin cambios: cargar corte o salida, cualquier operador activo con PIN; anular, solo admin con motivo |

Advertencia asumida: una cuenta que mezcla plata personal con la del taller nunca va a cuadrar. Esa cuenta se deja sin cuadrar (solo en el tablero).

## Datos

### `cash_counts`

- Nueva columna `method text not null default 'cash'`, con check en (`cash`, `transfer`, `mercadopago`, `uala`, `brubank`).
- Índice `(method, at desc)`.

### `cash_movements`

- Nueva columna `method text not null default 'cash'`, mismo check.
- Nueva columna `to_method text null`, mismo check cuando no es null.
- El check de `kind` suma `transfer`.
- Checks: `(kind = 'transfer') = (to_method is not null)` y `to_method is distinct from method`.
- Una devolución (`refund`) o gasto puede salir de cualquier cuenta.

### `cash_entries` (ingresos)

Se agrega la columna `kind text` para poder armar "cobrado por tipo":

| `source` | `kind` |
|---|---|
| `order_payment` | `deposit` · `balance` · `full` (según `payment_kind`), o `payment` si es null |
| `sale` | `counter` (incluye Mercado Libre) |
| `filament` | `filament` |

El resto de las columnas y las reglas de qué cuenta como ingreso no cambian (la entrega de un pedido nunca es ingreso; sin anulados).

## Funciones

Todas conservan `security definer`, `set search_path = ''` y los `revoke`/`grant` del spec anterior.

**Guarda del pase de operador.** Las funciones `register_cash_count`, `register_cash_movement`, `void_cash_count` y `void_cash_movement` hoy tienen `perform public._require_session(p_operator);` como primera línea de su cuerpo, inyectada por la migración `20261214141017_operator_session.sql` (no está en `20261214135401_cash_register.sql`). Al reemplazarlas hay que escribir esa línea **explícita** en las definiciones nuevas, justo después del `begin`, antes de cualquier otra cosa. `void_cash_count` y `void_cash_movement` no cambian de firma ni de cuerpo.

| Función | Cambio |
|---|---|
| `cash_entries(p_from, p_to)` | Gana la columna `kind`. Cambia el tipo de retorno: se hace `drop function` y se crea de nuevo |
| `cash_expected(p_at default null, p_method default 'cash')` | Calcula por cuenta. `base` y `since` salen del último corte **de ese medio** (`at < p_at`, estricto). `cash_in` = ingresos con `method = p_method` + pasajes recibidos (`to_method = p_method`). `cash_out` = salidas no anuladas con `method = p_method` (incluye pasajes enviados). `expected = base + cash_in − cash_out`. Los nombres de columna no cambian, así que el front viejo sigue andando |
| `register_cash_count(p_counted, p_operator, p_note default null, p_method default 'cash')` | Valida el medio. Lock advisory **por medio** (`hashtext('public.cash_counts:' \|\| p_method)`): dos medios se cortan a la vez, dos cortes del mismo medio se serializan |
| `register_cash_movement(p_kind, p_amount, p_reason, p_operator, p_order default null, p_sale default null, p_method default 'cash', p_to_method default null)` | Valida el medio. Si `p_kind = 'transfer'` exige `p_to_method` distinto del origen y no acepta pedido ni venta. Si no es `transfer`, `p_to_method` debe ser null |
| `cash_counts_between(p_from, p_to)` | Devuelve también `method`; `expected_now` se recalcula con el medio del corte |

Mensajes de error en castellano rioplatense: "Elegí el medio", "Elegí a qué cuenta pasa la plata", "El origen y el destino tienen que ser distintos", "Ese medio no se cuadra".

Como cambian las firmas, se hace `drop function` de las anteriores (`cash_expected(timestamptz)`, `register_cash_count(numeric, uuid, text)`, `register_cash_movement(text, numeric, text, uuid, uuid, uuid)`, `cash_counts_between` y `cash_entries`) en la misma migración, para no dejar sobrecargas que confundan a PostgREST. Después se reaplican los `revoke execute ... from public, anon` y `grant execute ... to authenticated`.

### `cash_open_orders()` (lectura)

Una función `security invoker` que devuelve, por pedido no cancelado: `order_id`, `title`, `status`, `paid` (suma de cobros `3d_service` no anulados del pedido) y `pending_balance`. El front la reparte:

- **Señas que quedan:** estado distinto de `delivered` y `cancelled`, y `paid > 0`.
- **Saldos por cobrar:** estado distinto de `cancelled` y `pending_balance > 0` (incluye entregados con deuda).

Los pedidos cancelados no cuentan. Si a uno cancelado se le devolvió la seña, se carga como devolución.

## Reglas de cálculo

- Primer corte de una cuenta = fondo inicial de esa cuenta. Antes del primer corte, `cash_expected` suma todo el histórico de ese medio (como hoy el efectivo).
- Ingresos con `method` null o `other` (incluye Mercado Libre, que hoy entra como `other`) no impactan en ninguna cuenta; se ven en el tablero y en "cobrado por tipo".
- Si una cuenta tiene comisiones o retenciones, la diferencia del corte las va a mostrar; se pueden cargar como `expense` con ese medio.
- Anular un corte vuelve a partir del corte anterior **del mismo medio**.

## Pantalla

La pestaña Caja de Ventas (`/admin/ventas?tab=caja`), de arriba hacia abajo:

1. **Tarjetas por medio** (una por cuenta que se cuadra). Cada una: "Debería haber $X", "desde el corte de las HH:MM (contado $Y)", diferencia del último corte (Justo / Faltan / Sobran) y botón **Hacer corte** propio. Sin corte: "Sin corte: contá la cuenta para empezar", sin destacar la cifra histórica. En celular se apilan en una columna.
2. Botón **Salida / pasaje entre cuentas**.
3. **Chips de período** (Hoy · Semana · Rango), como hoy.
4. **Cobrado en el período:** tabla tipo × medio. Filas: Seña, Saldo, Pago total, Cobro sin tipo (si hay), Mostrador, Filamento y Total. Columnas: Efectivo, Transferencia, Mercado Pago, Ualá, Brubank, Otros y Total. En celular se desplaza horizontalmente. Salidas del período por medio en una fila aparte.
5. **Señas que quedan** y **Saldos por cobrar:** dos paneles con total y lista de pedidos (título, monto, link a `/admin/orders/<id>`). Reemplazan el aviso actual "Entregados con saldo pendiente" (`listUnpaidDeliveries`), que se elimina.
6. **Movimientos:** línea de tiempo como hoy, con chips para filtrar por medio (Todos · Efectivo · Transferencia · …). Cada fila muestra su medio; las salidas muestran "de X" y los pasajes "X → Y". Los cortes muestran el medio. "Mostrar anulados" igual que hoy.

**Hacer corte** (hoja): se abre desde la tarjeta de un medio y ya sabe cuál es; el título y el esperado lo dicen. Muestra "Faltan / Sobran / Justo" al guardar, como hoy.

**Salida / pasaje** (hoja, reemplaza "Salida de efectivo"): selector de medio (default Efectivo), tipo (Gasto / Retiro / Devolución / Pasaje entre cuentas), monto y motivo. Devolución mantiene el vínculo opcional a un cobro. Pasaje muestra "A qué cuenta" (excluye el origen) y oculta el vínculo a un cobro.

Admin: **Anular** con motivo en cada salida, pasaje y corte, como hoy.

**Números** no cambia. `loadSummary` y `loadStats` siguen leyendo `cash_entries`; la columna nueva `kind` es compatible.

## Despliegue

- La migración se aplica **junto** con el merge del front. Hasta que el front nuevo esté en producción no se usan cortes ni salidas de otros medios: el front viejo los mostraría como si fueran de efectivo.
- Una vez aplicada, el front viejo sigue andando con efectivo, porque todos los parámetros nuevos tienen default.
- La etapa 2 del pase de operador (`supabase/pending/operator_session_enforce.sql`) se aplica recién cuando el front nuevo esté en producción, igual que antes.
- Antes de aplicar la migración en `bukjmleercxlxbexekos`: correr los chequeos con rollback y pedir OK al usuario para la corrida y para el `apply_migration`.

## Errores y bordes

- Corte de un medio sin operador: "Poné tu PIN para usar la caja".
- Medio que no se cuadra (`other`) en un corte o salida: error "Ese medio no se cuadra".
- Pasaje con origen = destino o sin destino: error en la base y validación en el formulario.
- Falla de carga de un panel: banner de error de la pestaña, como hoy.
- Dos cortes del mismo medio al mismo tiempo: el segundo espera y parte del primero (lock por medio).
- Un pasaje anulado deja de restar en el origen y de sumar en el destino a la vez, porque es una sola fila.

## Pruebas

- **Chequeos SQL con rollback** (`supabase/checks/cash_checks.sql`, ampliado; termina siempre en error a propósito): esperado por medio y primer corte como fondo; ingresos del medio correcto; salida por transferencia resta en `transfer` y no en `cash`; pasaje resta en el origen y suma en el destino; anular el pasaje revierte las dos puntas; cortes de dos medios independientes; medio inválido y `other` rechazados; origen = destino rechazado; corte anulado vuelve al anterior del mismo medio; `cash_entries.kind` por fuente; `anon` sin ejecutar; la guarda `_require_session` presente en las cuatro funciones; `cash_open_orders` reparte señas y saldos.
- **Vitest:** cálculo puro de tabla tipo × medio; reparto de señas y saldos; filtro por medio de la línea de tiempo; hojas de corte y de salida con medio y pasaje; tarjetas por medio (con y sin corte); `cash.api` con los parámetros nuevos.
- **Navegador:** pestaña Caja con datos reales sin crear cortes ni salidas; ancho de celular.

## Fuera de esta etapa

- Cuentas como entidades con saldo propio (`cash_accounts`).
- Conciliación automática con extractos bancarios o de Mercado Pago.
- Mercado Libre como ingreso de la cuenta de Mercado Pago (hoy entra como `other`).
- Cuadrar "Otros".
