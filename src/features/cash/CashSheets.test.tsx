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

const saved = (p: Record<string, unknown> = {}) => ({
  id: 'c1',
  at: 'x',
  method: 'cash',
  counted: 14000,
  expected: 15000,
  difference: -1000,
  note: null,
  operator_id: 'op1',
  voided_at: null,
  void_reason: null,
  expected_now: 15000,
  ...p,
})

describe('CashCountSheet', () => {
  beforeEach(() => {
    api.registerCashCount.mockReset()
    op.current = { id: 'op1' }
  })

  it('muestra lo esperado, guarda lo contado y la diferencia', async () => {
    api.registerCashCount.mockResolvedValue(saved())
    const onSaved = vi.fn()
    render(
      <CashCountSheet
        open
        method="cash"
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
    expect(api.registerCashCount).toHaveBeenCalledWith(
      14000,
      'op1',
      '',
      'cash',
    )
    expect(screen.getByText(/Faltan/)).toHaveTextContent('$1.000')
    fireEvent.click(screen.getByRole('button', { name: 'Listo' }))
    expect(onSaved).toHaveBeenCalled()
  })

  it('corta la cuenta que le pasan y lo dice en el título', async () => {
    api.registerCashCount.mockResolvedValue(
      saved({ method: 'transfer', counted: 5000, expected: 5000, difference: 0 }),
    )
    render(
      <CashCountSheet
        open
        method="transfer"
        expected={EXPECTED}
        onClose={() => {}}
        onSaved={() => {}}
      />,
    )
    expect(
      screen.getByRole('heading', { name: 'Hacer corte · Transferencia' }),
    ).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Saldo contado en Transferencia'), {
      target: { value: '5000' },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Guardar corte' }))
    })
    expect(api.registerCashCount).toHaveBeenCalledWith(
      5000,
      'op1',
      '',
      'transfer',
    )
    expect(screen.getByText(/Cierra justo/)).toBeInTheDocument()
  })

  it('no deja guardar vacío ni sin PIN', async () => {
    render(
      <CashCountSheet
        open
        method="cash"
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
        method="cash"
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

  const renderSheet = (onSaved = () => {}) =>
    render(
      <CashOutSheet
        open
        entries={entries}
        onClose={() => {}}
        onSaved={onSaved}
      />,
    )

  it('carga un gasto de efectivo con monto y motivo', async () => {
    const onSaved = vi.fn()
    renderSheet(onSaved)
    expect(
      screen.getByRole('dialog', { name: 'Salida / pasaje' }),
    ).toBeInTheDocument()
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
        method: 'cash',
        toMethod: null,
      },
      'op1',
    )
    expect(onSaved).toHaveBeenCalled()
  })

  it('un gasto puede salir de otra cuenta', async () => {
    renderSheet()
    fireEvent.change(screen.getByLabelText('Medio'), {
      target: { value: 'transfer' },
    })
    fireEvent.change(screen.getByLabelText('Monto'), {
      target: { value: '100' },
    })
    fireEvent.change(screen.getByLabelText('Motivo'), {
      target: { value: 'comisión' },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Guardar salida' }))
    })
    expect(api.registerCashMovement).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'expense', method: 'transfer', toMethod: null }),
      'op1',
    )
  })

  it('una devolución puede apuntar al cobro de un pedido', async () => {
    renderSheet()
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
        method: 'cash',
        toMethod: null,
      },
      'op1',
    )
  })

  it('un pasaje pide la cuenta de destino y no ofrece el origen', async () => {
    renderSheet()
    fireEvent.click(screen.getByRole('radio', { name: 'Pasaje entre cuentas' }))
    fireEvent.change(screen.getByLabelText('Desde la cuenta'), {
      target: { value: 'transfer' },
    })
    const to = screen.getByLabelText('A la cuenta') as HTMLSelectElement
    expect(
      Array.from(to.options).map((o) => o.value),
    ).toEqual(['', 'cash', 'mercadopago', 'uala', 'brubank'])
    expect(screen.queryByLabelText('¿De qué cobro?')).not.toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Monto'), {
      target: { value: '300' },
    })
    fireEvent.change(screen.getByLabelText('Motivo'), {
      target: { value: 'pasé a MP' },
    })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Guardar salida' }))
    })
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Elegí a qué cuenta pasa la plata',
    )
    expect(api.registerCashMovement).not.toHaveBeenCalled()

    fireEvent.change(to, { target: { value: 'mercadopago' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Guardar salida' }))
    })
    expect(api.registerCashMovement).toHaveBeenCalledWith(
      {
        kind: 'transfer',
        amount: 300,
        reason: 'pasé a MP',
        orderId: null,
        saleId: null,
        method: 'transfer',
        toMethod: 'mercadopago',
      },
      'op1',
    )
  })

  it('al cambiar el origen se limpia un destino que quedó igual', () => {
    renderSheet()
    fireEvent.click(screen.getByRole('radio', { name: 'Pasaje entre cuentas' }))
    fireEvent.change(screen.getByLabelText('A la cuenta'), {
      target: { value: 'uala' },
    })
    fireEvent.change(screen.getByLabelText('Desde la cuenta'), {
      target: { value: 'uala' },
    })
    expect((screen.getByLabelText('A la cuenta') as HTMLSelectElement).value).toBe(
      '',
    )
  })

  it('pide motivo y monto válidos', async () => {
    renderSheet()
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
