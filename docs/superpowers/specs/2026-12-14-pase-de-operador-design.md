# Pase de operador — diseño

Fecha: 2026-12-14 · Estado: enfoque y bloqueo de PIN elegidos por el usuario en chat

## Problema

Las funciones de la base confían en el `p_operator` que manda el navegador. El PIN se
verifica en la pantalla (`verify_operator_pin`) y no queda rastro en los pedidos
siguientes: con la sesión del taller se puede llamar por RPC con el id de un admin.
Además el PIN (4 cifras) se puede probar sin límite, y `transactions` y
`filament_movements` se pueden modificar y borrar directo, sin pasar por funciones.

## Solución

1. `operator_login(p_operator, p_pin)` verifica el PIN y devuelve un pase secreto
   (32 bytes). En `operator_sessions` se guarda solo su hash, con la persona, la
   cuenta (`auth.uid()`) y el vencimiento. RLS sin políticas: nadie la lee.
2. El navegador manda el pase en el encabezado `x-operator-token`, solo a `/rest/v1/`
   (las edge functions no lo necesitan y romperían CORS).
3. `_require_session(p_operator)` exige que el pase sea válido y de esa persona. Se
   llama al comienzo de cada función que recibe el operador. Solo aplica a pedidos con
   rol `authenticated`: el servidor (`service_role`: Mercado Libre, Mercado Pago,
   tienda) y el editor SQL no se ven afectados.
4. Vence a los 30 minutos sin uso. El navegador lo renueva con `operator_touch()`
   mientras se usa la app (como mucho cada 5 minutos) y lo borra con
   `operator_logout()` al bloquear. Si la base lo rechaza, la pantalla pide el PIN.
5. 5 PIN mal seguidos para una persona la bloquean 5 minutos (`operator_pin_attempts`).
6. `create_operator`, `set_operator_pin` y `set_operator_products` exigen además el
   pase del admin, así su PIN no se puede probar por ahí.
7. Se quita la escritura directa en `transactions` y `filament_movements` (la app solo
   las lee).

Para quien usa la app no cambia nada: se pone el PIN como hoy.

## Despliegue en dos etapas

El front en producción todavía no manda el pase; exigirlo de entrada rompería las
ventas y los cobros.

| Etapa | Migración | Qué hace | Cuándo |
|---|---|---|---|
| 1 · convivencia | `operator_session` | Todo lo anterior, pero sin pase se deja pasar; con pase, tiene que ser válido y de esa persona | Ya |
| 2 · exigir | `operator_session_enforce` | Sin pase se rechaza; se revoca `verify_operator_pin` | Después de que el front nuevo esté en producción |

La protección real empieza en la etapa 2.

## Cómo se modifican las funciones

La migración toma la definición **viva** de cada función (`pg_get_functiondef`) e
inserta la llamada al comienzo, para no pisar cambios hechos fuera del repo. Falla si
alguna función de la lista no existe o no queda con la llamada.

## Fuera de alcance

- `orders`, `products` y `filament_colors` se siguen editando directo desde la app
  (incluye montos del pedido). Cerrarlo implica pasar esas cargas a funciones.
- PIN de más de 4 cifras.
