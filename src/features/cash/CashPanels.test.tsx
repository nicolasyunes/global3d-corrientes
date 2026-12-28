import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import CashAccounts from './CashAccounts'
import CashBreakdown from './CashBreakdown'
import CashOrders from './CashOrders'
import type {
  AccountMethod,
  CashCount,
  CashEntry,
  CashExpected,
  CashMovement,
  OpenOrder,
} from './cash'

const noCut: CashExpected = {
  expected: 99999999,
  base: 0,
  since: null,
  cash_in: 99999999,
  cash_out: 0,
}
const cut: CashExpected = {
  expected: 13000,
  base: 10000,
  since: '2026-11-19T09:00:00Z',
  cash_in: 5000,
  cash_out: 2000,
}
const expectedAll = (over: Partial<Record<AccountMethod, CashExpected>> = {}) =>
  ({
    cash: noCut,
    transfer: noCut,
    mercadopago: noCut,
    uala: noCut,
    brubank: noCut,
    ...over,
  }) as Record<AccountMethod, CashExpected>
const lastAll = (over: Partial<Record<AccountMethod, CashCount | null>> = {}) =>
  ({
    cash: null,
    transfer: null,
    mercadopago: null,
    uala: null,
    brubank: null,
    ...over,
  }) as Record<AccountMethod, CashCount | null>
const lastCount = (difference: number): CashCount => ({
  id: 'c1',
  at: '2026-11-19T09:00:00Z',
  method: 'cash',
  counted: 10000,
  expected: 10000 - difference,
  difference,
  note: null,
  operator_id: null,
  voided_at: null,
  void_reason: null,
  expected_now: 10000 - difference,
})

describe('CashAccounts', () => {
  it('una tarjeta por cuenta; la que tiene corte muestra lo que debería haber', () => {
    render(
      <CashAccounts
        expected={expectedAll({ cash: cut })}
        last={lastAll({ cash: lastCount(-500) })}
        onCount={() => {}}
      />,
    )
    const cash = screen.getByRole('article', { name: 'Efectivo' })
    expect(within(cash).getByText('$13.000')).toBeInTheDocument()
    expect(within(cash).getByText(/desde el corte de las/)).toHaveTextContent(
      '$10.000',
    )
    expect(within(cash).getByText(/Faltan \$500/)).toBeInTheDocument()
    expect(screen.getAllByRole('article')).toHaveLength(5)
  })

  it('una cuenta sin corte no destaca la cifra histórica', () => {
    render(
      <CashAccounts
        expected={expectedAll()}
        last={lastAll()}
        onCount={() => {}}
      />,
    )
    const t = screen.getByRole('article', { name: 'Transferencia' })
    expect(
      within(t).getByText('Sin corte: contá la cuenta para empezar'),
    ).toBeInTheDocument()
    expect(within(t).queryByText(/99\.999\.999/)).not.toBeInTheDocument()
  })

  it('muestra Justo / Sobran según el último corte', () => {
    render(
      <CashAccounts
        expected={expectedAll({ cash: cut, uala: cut })}
        last={lastAll({ cash: lastCount(0), uala: lastCount(250) })}
        onCount={() => {}}
      />,
    )
    expect(
      within(screen.getByRole('article', { name: 'Efectivo' })).getByText(
        /Justo/,
      ),
    ).toBeInTheDocument()
    expect(
      within(screen.getByRole('article', { name: 'Ualá' })).getByText(
        /Sobran \$250/,
      ),
    ).toBeInTheDocument()
  })

  it('el botón de cada tarjeta avisa qué cuenta se corta', () => {
    const onCount = vi.fn()
    render(
      <CashAccounts
        expected={expectedAll()}
        last={lastAll()}
        onCount={onCount}
      />,
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Hacer corte de Mercado Pago' }),
    )
    expect(onCount).toHaveBeenCalledWith('mercadopago')
  })
})

describe('CashBreakdown', () => {
  const entries: CashEntry[] = [
    {
      at: 'x',
      source: 'order_payment',
      ref_id: 'a',
      order_id: 'o1',
      kind: 'deposit',
      label: 'Seña · Trofeos',
      method: 'cash',
      amount: 5000,
      operator_id: null,
    },
    {
      at: 'x',
      source: 'order_payment',
      ref_id: 'b',
      order_id: 'o1',
      kind: 'balance',
      label: 'Saldo · Trofeos',
      method: 'transfer',
      amount: 700,
      operator_id: null,
    },
    {
      at: 'x',
      source: 'sale',
      ref_id: 'c',
      order_id: null,
      kind: 'counter',
      label: 'Venta · Vaso',
      method: 'transfer',
      amount: 3000,
      operator_id: null,
    },
  ]
  const movements: CashMovement[] = [
    {
      id: 'm1',
      at: 'x',
      kind: 'expense',
      amount: 2000,
      reason: 'cinta',
      order_id: null,
      sale_id: null,
      method: 'cash',
      to_method: null,
      operator_id: null,
      voided_at: null,
      void_reason: null,
    },
  ]

  it('cruza tipo por medio con totales', () => {
    render(<CashBreakdown entries={entries} movements={movements} />)
    const table = screen.getByRole('table', {
      name: 'Cobrado por tipo y medio',
    })
    const row = (name: string) =>
      within(table).getByRole('rowheader', { name }).closest('tr') as HTMLElement
    expect(row('Seña')).toHaveTextContent('$5.000')
    expect(row('Saldo')).toHaveTextContent('$700')
    expect(row('Mostrador')).toHaveTextContent('$3.000')
    expect(row('Total')).toHaveTextContent('$8.700')
    expect(row('Salidas')).toHaveTextContent('$2.000')
  })

  it('no muestra "Cobro sin tipo" si no hay', () => {
    render(<CashBreakdown entries={entries} movements={movements} />)
    expect(screen.queryByText('Cobro sin tipo')).not.toBeInTheDocument()
  })
})

describe('CashOrders', () => {
  const orders: OpenOrder[] = [
    { orderId: 'o7', title: 'Trofeos', status: 'in_queue', paid: 5000, pendingBalance: 5000 },
    { orderId: 'o9', title: 'Llaveros', status: 'delivered', paid: 6000, pendingBalance: 4000 },
  ]

  it('reparte señas que quedan y saldos por cobrar, con link al pedido', () => {
    render(
      <MemoryRouter>
        <CashOrders orders={orders} />
      </MemoryRouter>,
    )
    const deposits = screen.getByRole('region', { name: 'Señas que quedan' })
    // El total es un <p>; el monto del pedido es un <span>, así no se confunden.
    expect(
      within(deposits).getByText('$5.000', { selector: 'p' }),
    ).toBeInTheDocument()
    expect(
      within(deposits).getByRole('link', { name: 'Trofeos' }),
    ).toHaveAttribute('href', '/admin/orders/o7')
    expect(within(deposits).queryByText('Llaveros')).not.toBeInTheDocument()

    const balances = screen.getByRole('region', { name: 'Saldos por cobrar' })
    expect(
      within(balances).getByText('$9.000', { selector: 'p' }),
    ).toBeInTheDocument()
    expect(
      within(balances).getByRole('link', { name: 'Llaveros' }),
    ).toHaveAttribute('href', '/admin/orders/o9')
  })

  it('sin pedidos dice que no hay', () => {
    render(
      <MemoryRouter>
        <CashOrders orders={[]} />
      </MemoryRouter>,
    )
    expect(screen.getAllByText('Ninguno.')).toHaveLength(2)
  })
})
