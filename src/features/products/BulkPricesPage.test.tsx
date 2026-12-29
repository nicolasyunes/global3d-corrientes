import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { applyMock, revertMock, listChangesMock } = vi.hoisted(() => ({
  applyMock: vi.fn(),
  revertMock: vi.fn(),
  listChangesMock: vi.fn(),
}))

vi.mock('./bulkPrices.api', () => ({
  applyPriceChange: applyMock,
  revertPriceChange: revertMock,
  listPriceChanges: listChangesMock,
}))
vi.mock('./products.api', () => ({
  listProducts: vi.fn().mockResolvedValue([
    { id: 'a', name: 'Vaso Boca', base_price: 22000, active: true },
    { id: 'b', name: 'Mate River', base_price: 11000, active: true },
    { id: 'c', name: 'Pausado', base_price: 5000, active: false },
  ]),
}))
vi.mock('@/features/operators/operator-context', () => ({
  useOperator: () => ({
    current: { id: 'adm' },
    byId: () => ({ name: 'Nico' }),
  }),
}))

import BulkPricesPage from './BulkPricesPage'

function renderPage() {
  render(
    <MemoryRouter>
      <BulkPricesPage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  listChangesMock.mockResolvedValue([])
  vi.spyOn(window, 'confirm').mockReturnValue(true)
})

describe('BulkPricesPage', () => {
  it('muestra el antes y el después y aplica solo lo elegido', async () => {
    applyMock.mockResolvedValue({ id: 'x', changed: 1, skipped: 0 })
    renderPage()
    await screen.findByText('Vaso Boca')
    // Los pausados no aparecen mientras "Solo activos" esté marcado.
    expect(screen.queryByText('Pausado')).toBeNull()

    fireEvent.change(screen.getByLabelText('Valor del cambio'), {
      target: { value: '10' },
    })
    expect(screen.getByText('$24.200')).toBeInTheDocument()
    expect(screen.getByText('$12.100')).toBeInTheDocument()

    fireEvent.click(screen.getByLabelText('Elegir Vaso Boca'))
    fireEvent.click(
      screen.getByRole('button', { name: 'Aplicar a 1 producto' }),
    )
    await waitFor(() => expect(applyMock).toHaveBeenCalledTimes(1))
    expect(applyMock.mock.calls[0][0]).toMatchObject({
      operatorId: 'adm',
      mode: 'pct',
      value: 10,
      roundTo: 100,
      items: [{ product_id: 'a', old_price: 22000, new_price: 24200 }],
    })
  })

  it('sin elegir productos ni valor no deja aplicar', async () => {
    renderPage()
    await screen.findByText('Vaso Boca')
    expect(
      screen.getByRole('button', { name: 'Elegí productos y un valor' }),
    ).toBeDisabled()
  })

  it('si cancelás la confirmación no cambia nada', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    renderPage()
    await screen.findByText('Vaso Boca')
    fireEvent.change(screen.getByLabelText('Valor del cambio'), {
      target: { value: '10' },
    })
    fireEvent.click(screen.getByLabelText('Elegir Vaso Boca'))
    fireEvent.click(
      screen.getByRole('button', { name: 'Aplicar a 1 producto' }),
    )
    expect(applyMock).not.toHaveBeenCalled()
  })

  it('el historial permite deshacer', async () => {
    revertMock.mockResolvedValue({ reverted: 3, skipped: 0 })
    listChangesMock.mockResolvedValue([
      {
        id: 'c1',
        created_at: '2026-12-20T15:00:00Z',
        operator_id: 'adm',
        note: 'filamento',
        mode: 'pct',
        value: 10,
        round_to: 100,
        item_count: 3,
        reverted_at: null,
      },
    ])
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Deshacer' }))
    await waitFor(() => expect(revertMock).toHaveBeenCalledWith('adm', 'c1'))
  })
})
