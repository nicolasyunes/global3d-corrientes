import { describe, expect, it } from 'vitest'
import { dropAction, type DragItem, type DropColumn } from './dragRules'

const COLUMNS: DropColumn[] = ['pending', 'printing', 'sand', 'paint', 'done']
const actions = (item: DragItem) =>
  Object.fromEntries(
    COLUMNS.map((c) => [c, dropAction(item, c)]).filter(([, a]) => a),
  )
const post = (from: 'sand' | 'paint', pp_paint: boolean): DragItem => ({
  kind: 'order',
  id: 'o1',
  title: 'Pedido',
  from,
  needsPaint: pp_paint,
})

describe('dropAction', () => {
  it('starts a pending piece only on "Imprimiendo"', () => {
    expect(
      actions({ kind: 'piece', id: 'p', title: 'P', from: 'pending' }),
    ).toEqual({ printing: 'start' })
  })

  it('sends a printing piece back or marks it printed', () => {
    expect(
      actions({ kind: 'piece', id: 'p', title: 'P', from: 'printing' }),
    ).toEqual({
      pending: 'unstart',
      sand: 'print',
      paint: 'print',
      done: 'print',
    })
  })

  it('moves a sanded order to paint, or to done when it has no paint', () => {
    expect(actions(post('sand', true))).toEqual({ paint: 'sand' })
    expect(actions(post('sand', false))).toEqual({ done: 'sand' })
  })

  it('finishes a painted order', () => {
    expect(actions(post('paint', true))).toEqual({ done: 'paint' })
  })
})
