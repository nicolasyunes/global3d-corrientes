import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  registerCashCount: vi.fn(),
  registerCashMovement: vi.fn(),
}))
vi.mock('./cash.api', () => api)
const op = vi.hoisted(() => ({
  current: { id: 'op1' } as { id: string } | null,
}))
vi.mock('@/features/operators/operator-context', () => ({
  useOperator: () => ({ current: op.current }),
}))

import CashCountSheet from './CashCountSheet'
import CashOutSheet from './CashOutSheet'

const EXPECTED = {
  expected: 15000,
  base: 10000,
  since: '2026-11-19T09:00:00Z',
  cash_in: 5000,
  cash_out: 0,
}

describe('CashCountSheet', () => {
  beforeEach(() => {
    api.registerCashCount.mockReset()
    op.current = { id: 'op1' }
  })

  it('muestra lo esperado, guarda lo contado y la diferencia', async () => {
    api.registerCashCount.mockResolvedValue({
      id: 'c1',
      at: 'x',
      counted: 14000,
      expected: 15000,
      difference: -1000,
      note: null,
      operator_id: 'op1',
      voided_at: null,
      void_reason: null,
      expected_now: 15000,
    })
    const onSaved = vi.fn()
    render(
      <CashCountSheet
        open
        expected={EXPECTED}
        onClose={() => {}}
        onSaved={onSaved}
      />,
    )
    expect(screen.getByText('$15.000')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Efectivo contado'), {
      target: { value: '14.000' },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Guardar corte' }))
    })
    expect(api.registerCashCount).toHaveBeenCalledWith(14000, 'op1', '')
    expect(screen.getByText(/Faltan/)).toHaveTextContent('$1.000')
    fireEvent.click(screen.getByRole('button', { name: 'Listo' }))
    expect(onSaved).toHaveBeenCalled()
  })

  it('no deja guardar vacío ni sin PIN', async () => {
    render(
      <CashCountSheet
        open
        expected={EXPECTED}
        onClose={() => {}}
        onSaved={() => {}}
      />,
    )
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Guardar corte' }))
    })
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Escribí cuánto contaste',
    )
    expect(api.registerCashCount).not.toHaveBeenCalled()
  })

  it('sin operador pide el PIN y deshabilita guardar', () => {
    op.current = null
    render(
      <CashCountSheet
        open
        expected={EXPECTED}
        onClose={() => {}}
        onSaved={() => {}}
      />,
    )
    expect(
      screen.getByText('Poné tu PIN para usar la caja'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar corte' })).toBeDisabled()
  })
})

describe('CashOutSheet', () => {
  beforeEach(() => {
    api.registerCashMovement.mockReset().mockResolvedValue({})
    op.current = { id: 'op1' }
  })

  const entries = [
    {
      at: '2026-11-19T10:00:00Z',
      source: 'order_payment' as const,
      ref_id: 't1',
      order_id: 'o1',
      kind: 'deposit' as const,
      label: 'Seña · Trofeos',
      method: 'cash',
      amount: 5000,
      operator_id: null,
    },
    {
      at: '2026-11-19T11:00:00Z',
      source: 'sale' as const,
      ref_id: 's1',
      order_id: null,
      kind: 'counter' as const,
      label: 'Venta · Vaso',
      method: 'cash',
      amount: 3000,
      operator_id: null,
    },
  ]

  it('carga un gasto con monto y motivo', async () => {
    const onSaved = vi.fn()
    render(
      <CashOutSheet
        open
        entries={entries}
        onClose={() => {}}
        onSaved={onSaved}
      />,
    )
    fireEvent.change(screen.getByLabelText('Monto'), {
      target: { value: '2.500' },
    })
    fireEvent.change(screen.getByLabelText('Motivo'), {
      target: { value: 'cinta' },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Guardar salida' }))
    })
    expect(api.registerCashMovement).toHaveBeenCalledWith(
      {
        kind: 'expense',
        amount: 2500,
        reason: 'cinta',
        orderId: null,
        saleId: null,
      },
      'op1',
    )
    expect(onSaved).toHaveBeenCalled()
  })

  it('una devolución puede apuntar al cobro de un pedido', async () => {
    render(
      <CashOutSheet
        open
        entries={entries}
        onClose={() => {}}
        onSaved={() => {}}
      />,
    )
    fireEvent.click(screen.getByRole('radio', { name: 'Devolución' }))
    fireEvent.change(screen.getByLabelText('¿De qué cobro?'), {
      target: { value: 'order_payment:t1' },
    })
    fireEvent.change(screen.getByLabelText('Monto'), {
      target: { value: '5000' },
    })
    fireEvent.change(screen.getByLabelText('Motivo'), {
      target: { value: 'canceló' },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Guardar salida' }))
    })
    expect(api.registerCashMovement).toHaveBeenCalledWith(
      {
        kind: 'refund',
        amount: 5000,
        reason: 'canceló',
        orderId: 'o1',
        saleId: null,
      },
      'op1',
    )
  })

  it('pide motivo y monto válidos', async () => {
    render(
      <CashOutSheet
        open
        entries={entries}
        onClose={() => {}}
        onSaved={() => {}}
      />,
    )
    fireEvent.change(screen.getByLabelText('Monto'), {
      target: { value: 'abc' },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Guardar salida' }))
    })
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Escribí el monto que sale')
    expect(alert).toHaveTextContent('Escribí el motivo')
    expect(api.registerCashMovement).not.toHaveBeenCalled()
  })
})
