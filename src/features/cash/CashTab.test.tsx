import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  listCashEntries: vi.fn(),
  getAllExpected: vi.fn(),
  listCashMovements: vi.fn(),
  listCashCounts: vi.fn(),
  listLastCounts: vi.fn(),
  listOpenOrders: vi.fn(),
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

const noCut = { expected: 99999999, base: 0, since: null, cash_in: 99999999, cash_out: 0 }

const mv = (p: Record<string, unknown>) => ({
  id: 'm1',
  at: at(12),
  kind: 'expense',
  amount: 2000,
  reason: 'cinta',
  order_id: null,
  sale_id: null,
  method: 'cash',
  to_method: null,
  operator_id: 'op1',
  voided_at: null,
  void_reason: null,
  ...p,
})

function seed() {
  api.listCashEntries.mockResolvedValue([
    {
      at: at(10),
      source: 'order_payment',
      ref_id: 't1',
      order_id: 'o1',
      kind: 'deposit',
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
      kind: 'counter',
      label: 'Venta · Vaso',
      method: 'transfer',
      amount: 3000,
      operator_id: 'op1',
    },
  ])
  api.getAllExpected.mockResolvedValue({
    cash: { expected: 13000, base: 10000, since: at(9), cash_in: 5000, cash_out: 2000 },
    transfer: noCut,
    mercadopago: noCut,
    uala: noCut,
    brubank: noCut,
  })
  api.listCashMovements.mockResolvedValue([
    mv({}),
    mv({ id: 'm2', kind: 'withdrawal', amount: 999, reason: 'error', voided_at: at(13), void_reason: 'mal' }),
    mv({
      id: 'm3',
      kind: 'transfer',
      amount: 300,
      reason: 'pasé a MP',
      method: 'transfer',
      to_method: 'mercadopago',
      at: at(12),
    }),
  ])
  api.listCashCounts.mockResolvedValue([
    {
      id: 'c1',
      at: at(9),
      method: 'cash',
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
  api.listLastCounts.mockResolvedValue({
    cash: null,
    transfer: null,
    mercadopago: null,
    uala: null,
    brubank: null,
  })
  api.listOpenOrders.mockResolvedValue([
    { orderId: 'o9', title: 'Llaveros', status: 'delivered', paid: 6000, pendingBalance: 4000 },
    { orderId: 'o7', title: 'Dados', status: 'in_queue', paid: 5000, pendingBalance: 5000 },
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

  it('muestra una tarjeta por cuenta con lo que debería haber', async () => {
    await renderTab()
    const cash = screen.getByRole('article', { name: 'Efectivo' })
    expect(within(cash).getByText('$13.000')).toBeInTheDocument()
    expect(within(cash).getByText(/desde el corte de las/)).toHaveTextContent(
      '$10.000',
    )
    expect(
      within(screen.getByRole('article', { name: 'Transferencia' })).getByText(
        'Sin corte: contá la cuenta para empezar',
      ),
    ).toBeInTheDocument()
  })

  it('cruza lo cobrado por tipo y por medio, con las salidas', async () => {
    await renderTab()
    const table = screen.getByRole('table', { name: 'Cobrado por tipo y medio' })
    const row = (name: string) =>
      within(table).getByRole('rowheader', { name }).closest('tr') as HTMLElement
    expect(row('Seña')).toHaveTextContent('$5.000')
    expect(row('Mostrador')).toHaveTextContent('$3.000')
    expect(row('Salidas')).toHaveTextContent('$2.000')
  })

  it('línea de tiempo con ingresos, salidas, pasajes y cortes; anulados ocultos', async () => {
    await renderTab()
    const list = screen.getByRole('list', { name: 'Movimientos' })
    expect(
      within(list).getByRole('link', { name: 'Seña · Trofeos' }),
    ).toHaveAttribute('href', '/admin/orders/o1')
    expect(within(list).getByText(/Gasto · cinta/)).toBeInTheDocument()
    expect(within(list).getByText(/Pasaje entre cuentas · pasé a MP/)).toBeInTheDocument()
    expect(within(list).getByText(/Transferencia → Mercado Pago/)).toBeInTheDocument()
    expect(within(list).queryByText(/Retiro · error/)).not.toBeInTheDocument()
    expect(within(list).getByText(/Faltan \$500/)).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Mostrar anulados'))
    expect(within(list).getByText(/Retiro · error/)).toBeInTheDocument()
  })

  it('filtra la línea de tiempo por medio', async () => {
    await renderTab()
    const list = screen.getByRole('list', { name: 'Movimientos' })
    const chips = screen.getByRole('group', { name: 'Filtrar por medio' })
    fireEvent.click(within(chips).getByRole('button', { name: 'Transferencia' }))
    expect(within(list).queryByText('Seña · Trofeos')).not.toBeInTheDocument()
    expect(within(list).getByText('Venta · Vaso')).toBeInTheDocument()
    expect(within(list).getByText(/Pasaje entre cuentas/)).toBeInTheDocument()
    fireEvent.click(within(chips).getByRole('button', { name: 'Todos' }))
    expect(within(list).getByText('Seña · Trofeos')).toBeInTheDocument()
  })

  it('muestra señas que quedan y saldos por cobrar', async () => {
    await renderTab()
    const deposits = screen.getByRole('region', { name: 'Señas que quedan' })
    expect(
      within(deposits).getByText('$5.000', { selector: 'p' }),
    ).toBeInTheDocument()
    expect(within(deposits).getByRole('link', { name: 'Dados' })).toHaveAttribute(
      'href',
      '/admin/orders/o7',
    )
    const balances = screen.getByRole('region', { name: 'Saldos por cobrar' })
    expect(
      within(balances).getByText('$9.000', { selector: 'p' }),
    ).toBeInTheDocument()
    expect(within(balances).getByRole('link', { name: 'Llaveros' })).toHaveAttribute(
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

  it('abre el corte de la cuenta elegida', async () => {
    await renderTab()
    fireEvent.click(
      screen.getByRole('button', { name: 'Hacer corte de Transferencia' }),
    )
    expect(screen.getByRole('dialog', { name: 'Hacer corte' })).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Hacer corte · Transferencia' }),
    ).toBeInTheDocument()
  })

  it('abre la hoja de salida / pasaje', async () => {
    await renderTab()
    fireEvent.click(screen.getByRole('button', { name: 'Salida / pasaje' }))
    expect(
      screen.getByRole('dialog', { name: 'Salida / pasaje' }),
    ).toBeInTheDocument()
  })

  it('muestra el error de carga', async () => {
    api.listCashEntries.mockRejectedValue(new Error('sin conexión'))
    await renderTab()
    expect(screen.getByRole('alert')).toHaveTextContent('sin conexión')
  })
})
