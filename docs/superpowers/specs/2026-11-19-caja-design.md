# Caja — diseño

Fecha: 2026-11-19 · Estado: aprobado en chat, pendiente de revisión escrita

## Problema

En **Ventas** (`/admin/ventas`) no aparecen las señas. Ventas es el libro de ventas (`sales`): un pedido entra recién al pasar a "Entregado", con su total completo. Las señas y saldos se guardan aparte, como cobros (`transactions` tipo `3d_service`). Hoy no hay ningún lugar que diga cuánta plata entró en un rato del día ni cuánto efectivo tiene que haber en la caja.

Además, en **Números**:

- **Resumen → Cobrado** lee las ventas de mostrador de `transactions` tipo `product_sale`. Desde el libro de ventas (2026-11-06) las ventas nuevas van a `sales` y no a `transactions`, así que las ventas de mostrador posteriores no se suman.
- **Caja y filamento → Efectivo / Transferencias esperadas** no suma los cobros de pedidos, y el texto de ayuda dice que los pedidos no tienen forma de cobro (la tienen desde 2026-10-09).

## Decisiones tomadas

| Tema | Decisión |
|---|---|
| Control | Cortes de caja en cualquier momento: se carga el efectivo contado y se guarda esperado, contado y diferencia |
| Cajas | Una sola caja de efectivo para los dos talleres |
| Continuidad | La caja no arranca de cero cada día: el punto de partida es lo contado en el último corte. El primer corte hace de fondo inicial |
| Salidas | Gasto del taller, retiro y devolución. No hay "ingreso de cambio" |
| Medios que no son efectivo | No se cuentan en el corte; se muestran solo como totales de referencia |
| Cuentas (saldo por banco / MP) | Fuera de esta etapa |
| Cargar corte o salida | Cualquier operador activo con PIN |
| Corregir / anular corte o salida | Solo operador admin, con motivo; no se borra |
| Entrega de un pedido | No es ingreso de plata (la plata entra con la seña y el saldo) |

## Ingresos: de dónde salen

Una sola función de base, `cash_entries(p_from timestamptz, p_to timestamptz)`, devuelve todos los ingresos del período, sin anulados, con estas columnas: `at`, `source` (`order_payment` · `sale` · `filament`), `ref_id`, `order_id` (null salvo cobros), `label` (texto para mostrar), `method`, `amount`, `operator_id`.

| Fuente | Filas | `at` | `method` |
|---|---|---|---|
| Cobros de pedidos | `transactions` con `type = '3d_service'` y `voided_at is null` | `transacted_at` | `method` |
| Ventas sin pedido | `sales` con `order_id is null` y `voided_at is null` (mostrador y Mercado Libre) | `sold_at` | `method`; Mercado Libre trae `other` |
| Filamento | `filament_sales` con `voided_at is null` | `created_at` | `payment` (`cash` / `transfer`) |

- Las ventas de `sales` con `order_id` (entregas de pedidos) **no** son ingresos: ya se contaron como cobros.
- Las filas de `transactions` tipo `product_sale` no se leen: el libro de ventas ya las copió a `sales` (`source_tx_id`).
- `label`: "Seña · <título del pedido>", "Saldo · …", "Pago total · …" (según `payment_kind`); "Venta · <resumen de ítems>"; "Filamento · <color> · <línea>".
- Es `security invoker` (respeta RLS de lectura de cada tabla) y se puede llamar como `authenticated`.

## Datos nuevos

### `cash_movements` — salidas de efectivo

| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid pk | |
| `at` | timestamptz | default `now()` |
| `kind` | text | check `expense` · `withdrawal` · `refund` |
| `amount` | numeric(12,2) | `> 0` |
| `reason` | text | obligatorio (no vacío) |
| `order_id` | uuid null → `orders` | opcional, para devoluciones |
| `sale_id` | uuid null → `sales` | opcional, para devoluciones |
| `operator_id` | uuid → `operators` | quién la cargó |
| `voided_at`, `voided_by`, `void_reason` | | igual que en `transactions`; check `(voided_at is null) = (void_reason is null)` |
| `created_at` | timestamptz | |

Siempre es efectivo: lo que sale por transferencia no pasa por la caja.

### `cash_counts` — cortes de caja

| Columna | Tipo | Notas |
|---|---|---|
| `id` | uuid pk | |
| `at` | timestamptz | default `now()` |
| `counted` | numeric(12,2) | `>= 0`, lo contado |
| `expected` | numeric(12,2) | lo que el sistema calculaba en ese momento (foto) |
| `difference` | numeric(12,2) | generada: `counted - expected` |
| `note` | text null | |
| `operator_id` | uuid → `operators` | |
| `voided_at`, `voided_by`, `void_reason` | | igual que arriba |
| `created_at` | timestamptz | |

RLS en las dos: solo lectura para `authenticated`; sin políticas de escritura. Escriben solo las funciones de abajo (`security definer`, `search_path = ''`), como el libro de ventas.

### Efectivo esperado

`cash_expected(p_at timestamptz default now())`:

```
último corte no anulado con at <= p_at  → base = counted, desde = at
(sin cortes → base = 0, desde = -infinity)
esperado = base
         + ingresos con method = 'cash' y desde < at <= p_at
         − salidas no anuladas con desde < at <= p_at
```

Devuelve `expected`, `base`, `since`, `cash_in`, `cash_out`.

### Funciones de escritura

| Función | Quién | Qué hace |
|---|---|---|
| `register_cash_movement(p_kind, p_amount, p_reason, p_operator, p_order, p_sale)` | operador activo | Valida y crea la salida. Error en castellano si falta motivo o el monto no es positivo |
| `void_cash_movement(p_id, p_operator, p_reason)` | admin | Anula con motivo |
| `register_cash_count(p_counted, p_operator, p_note)` | operador activo | Calcula `cash_expected(now())` dentro de la misma transacción, guarda la foto y devuelve la fila |
| `void_cash_count(p_id, p_operator, p_reason)` | admin | Anula con motivo; el siguiente cálculo vuelve a partir del corte anterior |

Ninguna función deja editar un corte: si se contó mal, se anula y se hace otro.

### Foto de lo esperado

Un corte guarda `expected` tal como estaba al hacerse. Si después se anula un cobro en efectivo anterior al corte, ese corte no cambia; el corte siguiente ya parte de lo contado, así que el cambio no se arrastra. La pantalla muestra en el corte un aviso "cambió algo antes de este corte" cuando el esperado recalculado hoy para ese momento difiere del guardado.

## Anular vs. devolución

- **Anular un cobro** (ya existe, `void_order_payment`): se cargó mal y la plata nunca entró. Sale de los ingresos.
- **Devolución** (salida nueva): la plata entró y se le devolvió al cliente. El cobro original queda; la salida baja la caja. No toca el saldo del pedido.

## Pantalla

**Ventas** pasa a tener dos pestañas: **Ventas** (la lista actual, sin cambios) y **Caja**. La pestaña vive en la URL (`?tab=caja`), igual que en Números.

Pestaña **Caja**:

1. **Arriba:** "Efectivo que debería haber: $X", con "desde el corte de las HH:MM (contado $Y)" o "sin cortes todavía". Botones **Hacer corte** y **Salida de efectivo**.
2. **Período:** Hoy · Semana · Rango, con los mismos chips que la lista de Ventas.
3. **Totales del período por medio:** Efectivo, Transferencia, Mercado Pago, Ualá, Brubank, Otros (incluye Mercado Libre). Y salidas de efectivo del período.
4. **Línea de tiempo** del período, de la más nueva a la más vieja: hora, qué fue, quién, medio y monto.
   - Ingresos con link al pedido o la venta.
   - Salidas en negativo, con tipo y motivo.
   - Cortes como fila destacada: contado, esperado y diferencia (verde si es 0, rojo si falta, ámbar si sobra).
   - Anulados ocultos, con casilla "Mostrar anulados".
5. **Aviso:** pedidos entregados en el período que siguen con saldo pendiente ("¿cobraste el saldo?"), con link a cada uno.

**Hacer corte** (hoja lateral, como Nueva venta): pide PIN si no hay operador, muestra lo esperado, campo de monto contado y nota. Al guardar muestra la diferencia.

**Salida de efectivo** (hoja lateral): tipo (Gasto / Retiro / Devolución), monto, motivo, y para devolución un pedido o venta opcional.

Admin: en cada salida y cada corte, botón **Anular** con motivo.

## Números

- **Resumen:** Cobrado y Cobrado por medio pasan a leer `cash_entries`. Así se suman las ventas de mostrador y de Mercado Libre posteriores al 2026-11-06. El reparto pedidos / directas / filamento sale de `source`.
- **Caja y filamento:** "Efectivo esperado" y "Transferencias esperadas" pasan a ser "Efectivo cobrado" y "Transferencias cobradas", calculadas con `cash_entries` (Mercado Pago sigue contando como transferencia, como hoy). Se corrige el texto de ayuda.

## Errores y bordes

- Montos con coma o punto: se usa el parseo que ya usa el cobro de pedidos (`parseMoney` de `orders/orderDraft.ts`) y se muestra con `pesos`; nunca `Number()` directo sobre el texto.
- Sin operador activo o PIN incorrecto: la función rechaza con mensaje.
- Corte con contado vacío: no se permite; contado 0 sí.
- Dos cortes casi al mismo tiempo: cada uno calcula su esperado en su transacción; el segundo parte del primero.
- Cobros con fecha vieja (cargados tarde): entran con la hora en que se cargaron; si eso es antes de un corte ya hecho, cuenta como "cambió algo antes de este corte".

## Tests

- **Migración:** se aplica con asserts dentro de un bloque que termina en error (rollback), antes de aplicarla de verdad. Casos: sin cortes; corte y después ingresos y salidas; corte anulado; cobro anulado; entrega de pedido que no suma; venta de mostrador; filamento; permisos (no admin no puede anular; anon no puede llamar nada).
- **Vitest:** lógica de totales por medio y armado de la línea de tiempo (`cash.ts`), la pestaña Caja (render, corte, salida, anulados) y el cambio de fuente en Resumen y Caja y filamento.
- Tests con Node 22 solo en el comando.

## Fuera de esta etapa

- Saldos por cuenta (banco, Mercado Pago, Ualá, Brubank) y pases entre cuentas.
- Elegir la fecha de un cobro hecho en otro momento.
- Una caja por sede.
- Ingreso de cambio a la caja sin venta.
