import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  listCashEntries: vi.fn(),
  getCashExpected: vi.fn(),
  listCashMovements: vi.fn(),
  listCashCounts: vi.fn(),
  listUnpaidDeliveries: vi.fn(),
  voidCashMovement: vi.fn(),
  voidCashCount: vi.fn(),
  registerCashCount: vi.fn(),
  registerCashMovement: vi.fn(),
}))
vi.mock('./cash.api', () => api)
const op = vi.hoisted(() => ({ isAdmin: true }))
vi.mock('@/features/operators/operator-context', () => ({
  useOperator: () => ({
    current: { id: 'op1' },
    isAdmin: op.isAdmin,
    byId: () => ({ name: 'Nico' }),
  }),
}))

import CashTab from './CashTab'

const now = new Date()
const at = (h: number) =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate(), h).toISOString()

function seed() {
  api.listCashEntries.mockResolvedValue([
    {
      at: at(10),
      source: 'order_payment',
      ref_id: 't1',
      order_id: 'o1',
      label: 'Seña · Trofeos',
      method: 'cash',
      amount: 5000,
      operator_id: 'op1',
    },
    {
      at: at(11),
      source: 'sale',
      ref_id: 's1',
      order_id: null,
      label: 'Venta · Vaso',
      method: 'transfer',
      amount: 3000,
      operator_id: 'op1',
    },
  ])
  api.getCashExpected.mockResolvedValue({
    expected: 13000,
    base: 10000,
    since: at(9),
    cash_in: 5000,
    cash_out: 2000,
  })
  api.listCashMovements.mockResolvedValue([
    {
      id: 'm1',
      at: at(12),
      kind: 'expense',
      amount: 2000,
      reason: 'cinta',
      order_id: null,
      sale_id: null,
      operator_id: 'op1',
      voided_at: null,
      void_reason: null,
    },
    {
      id: 'm2',
      at: at(12),
      kind: 'withdrawal',
      amount: 999,
      reason: 'error',
      order_id: null,
      sale_id: null,
      operator_id: 'op1',
      voided_at: at(13),
      void_reason: 'mal',
    },
  ])
  api.listCashCounts.mockResolvedValue([
    {
      id: 'c1',
      at: at(9),
      counted: 10000,
      expected: 10500,
      difference: -500,
      note: null,
      operator_id: 'op1',
      voided_at: null,
      void_reason: null,
      expected_now: 10500,
    },
  ])
  api.listUnpaidDeliveries.mockResolvedValue([
    { orderId: 'o9', title: 'Llaveros', balance: 4000, at: at(14) },
  ])
}

async function renderTab() {
  render(
    <MemoryRouter>
      <CashTab />
    </MemoryRouter>,
  )
  await act(async () => {})
}

describe('CashTab', () => {
  beforeEach(() => {
    for (const f of Object.values(api)) f.mockReset()
    op.isAdmin = true
    seed()
  })

  it('muestra el efectivo esperado y desde qué corte', async () => {
    await renderTab()
    expect(screen.getByText('$13.000')).toBeInTheDocument()
    expect(screen.getByText(/desde el corte de las/)).toHaveTextContent(
      '$10.000',
    )
  })

  it('totales por medio del período y salidas', async () => {
    await renderTab()
    const totals = screen.getByRole('list', { name: 'Totales por medio' })
    expect(
      within(totals).getByText('Efectivo').closest('li'),
    ).toHaveTextContent('$5.000')
    expect(
      within(totals).getByText('Transferencia').closest('li'),
    ).toHaveTextContent('$3.000')
    expect(
      within(totals).getByText('Salidas de efectivo').closest('li'),
    ).toHaveTextContent('$2.000')
  })

  it('línea de tiempo con ingresos, salidas y cortes; anulados ocultos', async () => {
    await renderTab()
    const list = screen.getByRole('list', { name: 'Movimientos' })
    expect(
      within(list).getByRole('link', { name: 'Seña · Trofeos' }),
    ).toHaveAttribute('href', '/admin/orders/o1')
    expect(within(list).getByText(/Gasto · cinta/)).toBeInTheDocument()
    expect(within(list).queryByText(/Retiro · error/)).not.toBeInTheDocument()
    expect(within(list).getByText(/Faltan \$500/)).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Mostrar anulados'))
    expect(within(list).getByText(/Retiro · error/)).toBeInTheDocument()
  })

  it('avisa de pedidos entregados con saldo', async () => {
    await renderTab()
    expect(screen.getByRole('link', { name: /Llaveros/ })).toHaveAttribute(
      'href',
      '/admin/orders/o9',
    )
  })

  it('un admin anula una salida con motivo', async () => {
    api.voidCashMovement.mockResolvedValue(undefined)
    await renderTab()
    const row = screen.getByText(/Gasto · cinta/).closest('li') as HTMLElement
    fireEvent.click(within(row).getByRole('button', { name: 'Anular' }))
    fireEvent.change(within(row).getByLabelText('Motivo de la anulación'), {
      target: { value: 'duplicada' },
    })
    await act(async () => {
      fireEvent.click(within(row).getByRole('button', { name: 'Confirmar' }))
    })
    expect(api.voidCashMovement).toHaveBeenCalledWith('m1', 'op1', 'duplicada')
  })

  it('quien no es admin no ve Anular', async () => {
    op.isAdmin = false
    await renderTab()
    expect(
      screen.queryByRole('button', { name: 'Anular' }),
    ).not.toBeInTheDocument()
  })

  it('abre las hojas de corte y de salida', async () => {
    await renderTab()
    fireEvent.click(screen.getByRole('button', { name: 'Hacer corte' }))
    expect(
      screen.getByRole('dialog', { name: 'Hacer corte' }),
    ).toBeInTheDocument()
  })

  it('muestra el error de carga', async () => {
    api.listCashEntries.mockRejectedValue(new Error('sin conexión'))
    await renderTab()
    expect(screen.getByRole('alert')).toHaveTextContent('sin conexión')
  })
})
