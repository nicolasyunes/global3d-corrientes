// Qué pasa al soltar una tarjeta del tablero de Taller en cada columna. Solo se
// avanza un paso; lo único que vuelve atrás es una pieza que se está imprimiendo.

export type DropColumn = 'pending' | 'printing' | 'sand' | 'paint' | 'done'

export type DragItem =
  | { kind: 'piece'; id: string; title: string; from: 'pending' | 'printing' }
  | {
      kind: 'order'
      id: string
      title: string
      from: 'sand' | 'paint'
      // Todavía le falta pintura.
      needsPaint: boolean
    }

export type DropAction = 'start' | 'unstart' | 'print' | 'sand' | 'paint'

export function dropAction(item: DragItem, to: DropColumn): DropAction | null {
  if (item.kind === 'piece') {
    if (item.from === 'pending') return to === 'printing' ? 'start' : null
    if (to === 'pending') return 'unstart'
    return to === 'printing' ? null : 'print'
  }
  if (item.from === 'paint') return to === 'done' ? 'paint' : null
  return to === (item.needsPaint ? 'paint' : 'done') ? 'sand' : null
}
