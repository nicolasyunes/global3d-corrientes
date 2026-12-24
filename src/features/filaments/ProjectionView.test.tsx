import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { designLines } from './fixtures'
import type { PendingPiece } from './projection'
import ProjectionView from './ProjectionView'

const api = vi.hoisted(() => ({
  listPendingPieces: vi.fn(),
  listOrdersWithoutPieces: vi.fn(),
  setPieceGrams: vi.fn(),
  setOpenFilament: vi.fn(),
  assignFilament: vi.fn(),
}))
vi.mock('./projection.api', () => api)

function piece(patch: Partial<PendingPiece>): PendingPiece {
  return {
    id: 'p1',
    label: 'Cabeza',
    color: 'Azul',
    filamentColorId: null,
    units: 100,
    grams: 100,
    orderId: 'o1',
    customer: 'Ana',
    item: 'Vaso',
    due: '2026-12-28',
    urgent: false,
    waiting: false,
    ...patch,
  }
}

const notice = vi.fn()
const stockChanged = vi.fn()

async function renderView(lines = designLines()) {
  render(
    <MemoryRouter>
      <ProjectionView
        lines={lines}
        operatorId="op-1"
        reloadKey={0}
        onStockChanged={stockChanged}
        onNotice={notice}
      />
    </MemoryRouter>,
  )
  await act(async () => {})
}

const card = (name: string) =>
  screen.getByRole('button', { name: new RegExp(`^${name}`) })

describe('ProjectionView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    api.listPendingPieces.mockResolvedValue([
      piece({}),
      piece({
        id: 'p2',
        label: 'Base',
        grams: null,
        units: 3,
        orderId: 'o2',
        customer: 'Beto',
      }),
      piece({ id: 'p3', waiting: true, units: 7 }),
    ])
    api.listOrdersWithoutPieces.mockResolvedValue([
      { id: 'o9', title: 'Cartel', customer: 'Caro', due: '2026-12-30' },
    ])
    api.setPieceGrams.mockResolvedValue(1)
    api.setOpenFilament.mockResolvedValue(undefined)
    api.assignFilament.mockResolvedValue(undefined)
  })

  it('shows what to buy and the orders that cannot be counted', async () => {
    await renderView()
    expect(card('Azul')).toHaveTextContent(/Comprar \d+ bobinas?/)
    expect(card('Azul')).toHaveTextContent('para el 28/12')
    expect(screen.getByText(/1 pedido sin piezas/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Caro · Cartel/ })).toHaveAttribute(
      'href',
      '/admin/orders/o9',
    )
    expect(screen.getByText(/\(7 u\.\)/)).toBeInTheDocument()
  })

  it('saves a missing weight', async () => {
    await renderView()
    const input = screen.getByRole('textbox', {
      name: 'Gramos de Base de Vaso',
    })
    fireEvent.change(input, { target: { value: '12,5' } })
    await act(async () => {
      fireEvent.submit(input.closest('form')!)
    })
    expect(api.setPieceGrams).toHaveBeenCalledWith('p2', 12.5, 'op-1')
    expect(api.listPendingPieces).toHaveBeenCalledTimes(2)
    expect(notice).toHaveBeenCalledWith('Peso de Base guardado (1 pieza)')
  })

  it('keeps the list of missing weights open after saving one', async () => {
    await renderView()
    const input = screen.getByRole('textbox', {
      name: 'Gramos de Base de Vaso',
    })
    fireEvent.change(input, { target: { value: '8' } })
    await act(async () => {
      fireEvent.submit(input.closest('form')!)
    })
    expect(screen.getByText(/Faltan pesos/).closest('details')).toHaveAttribute(
      'open',
    )
  })

  it('does not save text that is not a number', async () => {
    await renderView()
    const input = screen.getByRole('textbox', {
      name: 'Gramos de Base de Vaso',
    })
    fireEvent.change(input, { target: { value: 'mucho' } })
    await act(async () => {
      fireEvent.submit(input.closest('form')!)
    })
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(api.setPieceGrams).not.toHaveBeenCalled()
  })

  it('remembers the margin and whether to count waiting orders', async () => {
    await renderView()
    fireEvent.click(
      screen.getByRole('checkbox', { name: /Sumar pedidos en espera/ }),
    )
    fireEvent.change(
      screen.getByRole('textbox', { name: /Margen por fallas/ }),
      { target: { value: '0' } },
    )
    expect(JSON.parse(localStorage.getItem('g3d.projection')!)).toEqual({
      margin: '0',
      waiting: true,
      days: '',
    })
    // 107 pieces at 100 g, no margin.
    expect(card('Azul')).toHaveTextContent('10,7 kg')
  })

  it('corrects an open spool', async () => {
    await renderView()
    fireEvent.click(card('Azul'))
    const [input] = screen.getAllByRole('textbox', {
      name: /Gramos abiertos de Azul/,
    })
    fireEvent.change(input, { target: { value: '350' } })
    await act(async () => {
      fireEvent.click(
        within(input.closest('form')!).getByRole('button', { name: 'Guardar' }),
      )
    })
    expect(api.setOpenFilament).toHaveBeenCalledWith(
      expect.any(String),
      350,
      'op-1',
    )
    expect(stockChanged).toHaveBeenCalled()
  })

  it('shows the database error instead of failing silently', async () => {
    api.setPieceGrams.mockRejectedValue(new Error('Falta aplicar la migración'))
    await renderView()
    const input = screen.getByRole('textbox', {
      name: 'Gramos de Base de Vaso',
    })
    fireEvent.change(input, { target: { value: '5' } })
    await act(async () => {
      fireEvent.submit(input.closest('form')!)
    })
    expect(screen.getByRole('alert')).toHaveTextContent('Falta aplicar')
  })

  it('ties free text to a catalog color only after confirming', async () => {
    api.listPendingPieces.mockResolvedValue([piece({ color: 'gris' })])
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    // Only the first brand: it has Gris Plomo and Gris Acero, no plain Gris.
    await renderView(designLines().slice(0, 1))
    fireEvent.click(card('Gris'))
    const [option] = screen.getAllByRole('button', { name: /^Usar Gris/ })
    await act(async () => {
      fireEvent.click(option)
    })
    expect(api.assignFilament).not.toHaveBeenCalled()

    confirm.mockReturnValue(true)
    await act(async () => {
      fireEvent.click(option)
    })
    expect(api.assignFilament).toHaveBeenCalledWith(
      ['p1'],
      expect.any(String),
      expect.stringMatching(/^Gris /),
      'op-1',
    )
    confirm.mockRestore()
  })

  it('copies the shopping list', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { clipboard: { writeText } })
    await renderView()
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'Copiar lista de compra' }),
      )
    })
    expect(writeText).toHaveBeenCalledWith(
      expect.stringMatching(/Filamento a comprar[\s\S]*× Azul \(PLA\)/),
    )
  })
})
