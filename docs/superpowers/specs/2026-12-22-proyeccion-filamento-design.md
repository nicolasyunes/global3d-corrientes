# Proyección de filamento

## Pedido
Saber cuánto filamento hay en el taller y, según los pedidos cargados, qué colores
hacen falta y cuántas bobinas.

## Lo que ya existe
Stock en bobinas enteras de 1 kg por marca y color, compras, salidas, ventas y conteo
semanal. Las piezas de cada pedido tienen color, cantidad pedida y cantidad hecha.

## Lo que falta
1. Gramos por pieza. Sin eso no hay proyección en peso.
2. Lo que queda en las bobinas abiertas. Al pasar una bobina a producción desaparece
   del stock aunque le quede casi todo.

## Diseño

### Base
- `order_production_tasks.grams`: gramos **por unidad** de la pieza.
- `piece_weights`: recuerda el peso por (producto, pieza). Una pieza nueva con el mismo
  nombre lo toma sola, así el peso se carga una única vez.
- `filament_colors.open_grams`: gramos en bobinas abiertas.
  - Sacar una bobina "a producción" suma 1000 g.
  - Marcar unidades impresas resta `unidades × gramos` (se deshace al desmarcar).
  - Se puede corregir a mano pesando la bobina.

### Cálculo (puro, en `projection.ts`)
- Demanda: unidades pendientes × gramos × (1 + margen por fallas, 10% por defecto) de
  pedidos abiertos. "En espera" se cuenta aparte, con casilla para incluirlos. Los
  pedidos web sin confirmar no cuentan.
- Agrupa por material + color. Un color escrito a mano ("rojo") se toma como PLA y suma
  el stock de todas las marcas con ese nombre. "Para pintar" va aparte.
- Disponible = bobinas enteras × 1000 + abiertas.
- A comprar = faltante redondeado hacia arriba en bobinas. Si no hay nada en stock y hay
  piezas pendientes sin peso, pide al menos 1.

### Pantalla
Vista **Proyección** en Filamentos: resumen, un renglón por color, detalle con pedidos,
carga de pesos y gramos abiertos, y "Copiar lista de compra".

Además: cada pieza del detalle del pedido tiene su campo de peso, y "Hoy" muestra un
aviso cuando hay colores que no alcanzan.

## Límites conocidos
- Las impresiones fallidas no descuentan; para eso están el margen y la corrección a mano.
- Los pedidos sin piezas no se pueden calcular; la pantalla los avisa.
- Sin la migración aplicada la pantalla funciona en unidades, sin gramos.
