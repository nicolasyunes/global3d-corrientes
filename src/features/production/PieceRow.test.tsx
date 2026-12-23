import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import PieceRow from './PieceRow'
import type { PieceRow as Piece } from './production.api'

vi.mock('@/features/operators/operator-context', () => ({
  useOperator: () => ({ byId: () => undefined }),
}))

const piece: Piece = {
  id: 'p1',
  order_id: 'o1',
  order_item_id: 'i1',
  label: 'pintar detalles',
  location: null,
  color: 'negro',
  quantity_total: 4,
  quantity_done: 2,
  status: 'printing',
  updated_by: null,
  position: 0,
  created_at: '',
  updated_at: '2026-09-30T10:00:00Z',
  filament_color_id: null,
  grams: null,
}

function renderRow(over: Partial<Piece> = {}) {
  const onEdit = vi.fn().mockResolvedValue(true)
  const onCycle = vi.fn()
  render(
    <ul>
      <PieceRow
        piece={{ ...piece, ...over }}
        busy={false}
        usedColors={['negro']}
        onCycle={onCycle}
        onIncrement={vi.fn()}
        onRemove={vi.fn()}
        onEdit={onEdit}
      />
    </ul>,
  )
  return { onEdit, onCycle }
}

describe('PieceRow inline editing', () => {
  it('renames a piece by typing over its name', () => {
    const { onEdit } = renderRow()
    const input = screen.getByLabelText('Nombre de la pieza')
    fireEvent.change(input, { target: { value: 'pintar detalles en fuego' } })
    fireEvent.blur(input)
    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }), {
      label: 'pintar detalles en fuego',
      color: 'negro',
      quantityTotal: 4,
    })
  })

  it('does not save an unchanged or empty name', () => {
    const { onEdit } = renderRow()
    const input = screen.getByLabelText('Nombre de la pieza')
    fireEvent.blur(input)
    fireEvent.change(input, { target: { value: '   ' } })
    fireEvent.blur(input)
    expect(onEdit).not.toHaveBeenCalled()
    expect(input).toHaveValue('pintar detalles')
  })

  it('steps the quantity, never below what is already printed', () => {
    const { onEdit } = renderRow({ quantity_total: 2 })
    expect(screen.getByRole('button', { name: /Una menos/ })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: /Una más/ }))
    expect(onEdit).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ quantityTotal: 3 }),
    )
  })

  it('changes the color from the popover', () => {
    const { onEdit } = renderRow()
    fireEvent.click(screen.getByRole('button', { name: /Color de pintar/ }))
    fireEvent.click(screen.getByRole('button', { name: 'rojo' }))
    fireEvent.click(screen.getByRole('button', { name: 'Listo' }))
    expect(onEdit).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ color: 'rojo' }),
    )
  })

  it('moves the state from the circle', () => {
    const { onCycle } = renderRow()
    fireEvent.click(screen.getByRole('button', { name: /Tocar para avanzar/ }))
    expect(onCycle).toHaveBeenCalledTimes(1)
  })
})

describe('PieceRow weight', () => {
  function renderWeight(grams: number | null | undefined) {
    const onWeigh = vi.fn()
    render(
      <ul>
        <PieceRow
          piece={{ ...piece, grams: grams as number | null }}
          busy={false}
          usedColors={[]}
          onCycle={vi.fn()}
          onIncrement={vi.fn()}
          onRemove={vi.fn()}
          onEdit={vi.fn()}
          onWeigh={onWeigh}
        />
      </ul>,
    )
    const input = screen.queryByRole('textbox', { name: /Gramos por unidad/ })
    return { onWeigh, input }
  }

  const type = (input: HTMLElement, value: string) => {
    fireEvent.change(input, { target: { value } })
    fireEvent.blur(input)
  }

  it('saves the weight of one unit, with a decimal comma', () => {
    const { onWeigh, input } = renderWeight(null)
    type(input!, '12,5')
    expect(onWeigh).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'p1' }),
      12.5,
    )
  })

  it('clears it when the box is emptied and ignores garbage', () => {
    const { onWeigh, input } = renderWeight(20)
    type(input!, 'x')
    expect(onWeigh).not.toHaveBeenCalled()
    expect(input).toHaveValue('20')
    type(input!, '')
    expect(onWeigh).toHaveBeenCalledWith(expect.anything(), null)
  })

  it('is hidden until the database has the column', () => {
    expect(renderWeight(undefined).input).toBeNull()
  })
})
