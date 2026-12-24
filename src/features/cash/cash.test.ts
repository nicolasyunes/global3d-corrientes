import { describe, expect, it } from 'vitest'
import {
  accountLabel,
  bucketOf,
  breakdownByKind,
  cashOutTotal,
  countChanged,
  differenceTone,
  entryHref,
  filterTimeline,
  methodTotals,
  outflowsByMethod,
  routeLabel,
  splitOpenOrders,
  timeline,
  type CashCount,
  type CashEntry,
  type CashMovement,
  type OpenOrder,
} from './cash'

const entry = (p: Partial<CashEntry>): CashEntry => ({
  at: '2026-11-19T12:00:00Z',
  source: 'sale',
  ref_id: 'r1',
  order_id: null,
  kind: 'counter',
  label: 'Venta · Vaso',
  method: 'cash',
  amount: 1000,
  operator_id: null,
  ...p,
})
const movement = (p: Partial<CashMovement>): CashMovement => ({
  id: 'm1',
  at: '2026-11-19T13:00:00Z',
  kind: 'expense',
  amount: 200,
  reason: 'cinta',
  order_id: null,
  sale_id: null,
  method: 'cash',
  to_method: null,
  operator_id: null,
  voided_at: null,
  void_reason: null,
  ...p,
})
const count = (p: Partial<CashCount>): CashCount => ({
  id: 'c1',
  at: '2026-11-19T14:00:00Z',
  method: 'cash',
  counted: 800,
  expected: 800,
  difference: 0,
  note: null,
  operator_id: null,
  voided_at: null,
  void_reason: null,
  expected_now: 800,
  ...p,
})
const order = (p: Partial<OpenOrder>): OpenOrder => ({
  orderId: 'o1',
  title: 'Trofeos',
  status: 'in_queue',
  paid: 5000,
  pendingBalance: 5000,
  ...p,
})

describe('bucketOf', () => {
  it('agrupa medios desconocidos o vacíos en Otros', () => {
    expect(bucketOf('cash')).toBe('cash')
    expect(bucketOf('uala')).toBe('uala')
    expect(bucketOf('other')).toBe('other')
    expect(bucketOf(null)).toBe('other')
    expect(bucketOf('cheque')).toBe('other')
  })
})

describe('methodTotals', () => {
  it('suma por medio en el orden fijo, con ceros', () => {
    const out = methodTotals([
      entry({ method: 'cash', amount: 1000 }),
      entry({ method: 'cash', amount: 500, ref_id: 'r2' }),
      entry({ method: 'transfer', amount: 700, ref_id: 'r3' }),
      entry({ method: null, amount: 50, ref_id: 'r4' }),
    ])
    expect(out.map((r) => [r.key, r.amount])).toEqual([
      ['cash', 1500],
      ['transfer', 700],
      ['mercadopago', 0],
      ['uala', 0],
      ['brubank', 0],
      ['other', 50],
    ])
    expect(out[0].label).toBe('Efectivo')
  })
})

describe('cashOutTotal', () => {
  it('no cuenta las salidas anuladas', () => {
    expect(
      cashOutTotal([
        movement({ amount: 200 }),
        movement({
          id: 'm2',
          amount: 999,
          voided_at: '2026-11-19T15:00:00Z',
          void_reason: 'x',
        }),
      ]),
    ).toBe(200)
  })
})

describe('timeline', () => {
  it('ordena de la más nueva a la más vieja y oculta anulados', () => {
    const rows = timeline(
      [entry({ at: '2026-11-19T12:00:00Z' })],
      [
        movement({ at: '2026-11-19T13:00:00Z' }),
        movement({
          id: 'm2',
          voided_at: '2026-11-19T13:30:00Z',
          void_reason: 'x',
        }),
      ],
      [count({ at: '2026-11-19T14:00:00Z' })],
      false,
    )
    expect(rows.map((r) => r.type)).toEqual(['count', 'movement', 'entry'])
  })

  it('muestra anulados si se pide', () => {
    const rows = timeline(
      [],
      [movement({ voided_at: '2026-11-19T13:30:00Z', void_reason: 'x' })],
      [count({ voided_at: '2026-11-19T15:00:00Z', void_reason: 'x' })],
      true,
    )
    expect(rows).toHaveLength(2)
  })

  it('con la misma hora, el corte va arriba de lo que incluye', () => {
    const at = '2026-11-19T14:00:00Z'
    const rows = timeline([entry({ at })], [], [count({ at })], false)
    expect(rows.map((r) => r.type)).toEqual(['count', 'entry'])
  })

  it('compara horas aunque vengan con distinto formato', () => {
    const rows = timeline(
      [
        entry({ at: '2026-11-19T12:00:00+00:00' }),
        entry({ ref_id: 'r2', at: '2026-11-19T12:30:00.123456Z' }),
      ],
      [],
      [],
      false,
    )
    expect(rows.map((r) => r.type === 'entry' && r.entry.ref_id)).toEqual([
      'r2',
      'r1',
    ])
  })
})

describe('differenceTone', () => {
  it('cero es ok, negativo falta, positivo sobra', () => {
    expect(differenceTone(0)).toBe('ok')
    expect(differenceTone(0.2)).toBe('ok')
    expect(differenceTone(-100)).toBe('short')
    expect(differenceTone(50)).toBe('over')
  })
})

describe('countChanged', () => {
  it('avisa si el esperado recalculado no coincide con la foto', () => {
    expect(countChanged(count({ expected: 800, expected_now: 800 }))).toBe(
      false,
    )
    expect(countChanged(count({ expected: 800, expected_now: 300 }))).toBe(true)
    expect(
      countChanged(
        count({
          expected: 800,
          expected_now: 300,
          voided_at: 'x',
          void_reason: 'y',
        }),
      ),
    ).toBe(false)
  })
})

describe('entryHref', () => {
  it('los cobros llevan al pedido', () => {
    expect(entryHref(entry({ source: 'order_payment', order_id: 'o1' }))).toBe(
      '/admin/orders/o1',
    )
    expect(entryHref(entry({}))).toBeNull()
  })
})

describe('accountLabel', () => {
  it('nombra cada cuenta y cae en Otros', () => {
    expect(accountLabel('cash')).toBe('Efectivo')
    expect(accountLabel('mercadopago')).toBe('Mercado Pago')
    expect(accountLabel(null)).toBe('Otros')
  })
})

describe('breakdownByKind', () => {
  const entries = [
    entry({ ref_id: 'a', kind: 'deposit', method: 'cash', amount: 5000 }),
    entry({ ref_id: 'b', kind: 'deposit', method: 'transfer', amount: 2000 }),
    entry({ ref_id: 'c', kind: 'balance', method: 'transfer', amount: 700 }),
    entry({ ref_id: 'd', kind: 'counter', method: 'uala', amount: 300 }),
    entry({ ref_id: 'e', kind: 'filament', method: null, amount: 50 }),
  ]

  it('arma la matriz tipo × medio con totales', () => {
    const out = breakdownByKind(entries)
    const deposit = out.rows.find((r) => r.key === 'deposit')!
    expect(deposit.label).toBe('Seña')
    expect(deposit.byMethod.cash).toBe(5000)
    expect(deposit.byMethod.transfer).toBe(2000)
    expect(deposit.total).toBe(7000)
    expect(out.rows.find((r) => r.key === 'filament')!.byMethod.other).toBe(50)
    expect(out.totals.transfer).toBe(2700)
    expect(out.total).toBe(8050)
  })

  it('oculta "Cobro sin tipo" si no hay, y lo muestra si hay', () => {
    expect(breakdownByKind(entries).rows.some((r) => r.key === 'payment')).toBe(false)
    const withPayment = breakdownByKind([entry({ kind: 'payment', amount: 90 })])
    expect(withPayment.rows.some((r) => r.key === 'payment')).toBe(true)
  })

  it('un tipo desconocido cuenta como cobro sin tipo', () => {
    const out = breakdownByKind([
      entry({ kind: 'rarisimo' as unknown as CashEntry['kind'], amount: 10 }),
    ])
    expect(out.rows.find((r) => r.key === 'payment')!.total).toBe(10)
    expect(out.total).toBe(10)
  })
})

describe('outflowsByMethod', () => {
  it('suma salidas por medio, sin anuladas ni pasajes', () => {
    const out = outflowsByMethod([
      movement({ amount: 200, method: 'cash' }),
      movement({ id: 'm2', amount: 100, method: 'transfer' }),
      movement({ id: 'm3', amount: 999, voided_at: 'x', void_reason: 'y' }),
      movement({ id: 'm4', kind: 'transfer', amount: 300, method: 'transfer', to_method: 'uala' }),
    ])
    expect(out.cash).toBe(200)
    expect(out.transfer).toBe(100)
    expect(out.uala).toBe(0)
  })
})

describe('splitOpenOrders', () => {
  it('separa señas que quedan de saldos por cobrar', () => {
    const out = splitOpenOrders([
      order({ orderId: 'a', status: 'in_queue', paid: 5000, pendingBalance: 5000 }),
      order({ orderId: 'b', status: 'delivered', paid: 6000, pendingBalance: 4000 }),
      order({ orderId: 'c', status: 'printing', paid: 0, pendingBalance: 3000 }),
      order({ orderId: 'd', status: 'cancelled', paid: 800, pendingBalance: 800 }),
      order({ orderId: 'e', status: 'finished', paid: 1000, pendingBalance: 0 }),
    ])
    expect(out.deposits.map((o) => o.orderId)).toEqual(['a', 'e'])
    expect(out.depositsTotal).toBe(6000)
    expect(out.balances.map((o) => o.orderId)).toEqual(['a', 'b', 'c'])
    expect(out.balancesTotal).toBe(12000)
  })
})

describe('filterTimeline', () => {
  const rows = timeline(
    [
      entry({ ref_id: 'x1', method: 'cash', at: '2026-11-19T10:00:00Z' }),
      entry({ ref_id: 'x2', method: 'transfer', at: '2026-11-19T11:00:00Z' }),
    ],
    [
      movement({ id: 'm1', method: 'cash', at: '2026-11-19T12:00:00Z' }),
      movement({
        id: 'm2',
        kind: 'transfer',
        method: 'transfer',
        to_method: 'mercadopago',
        at: '2026-11-19T12:30:00Z',
      }),
    ],
    [count({ id: 'c1', method: 'mercadopago', at: '2026-11-19T13:00:00Z' })],
    false,
  )

  it('con "all" devuelve todo', () => {
    expect(filterTimeline(rows, 'all')).toHaveLength(5)
  })

  it('filtra por la cuenta de cada fila; un pasaje aparece en origen y destino', () => {
    expect(filterTimeline(rows, 'cash').map((r) => r.key)).toEqual(['m-m1', 'e-sale-x1'])
    expect(filterTimeline(rows, 'transfer').map((r) => r.key)).toEqual(['m-m2', 'e-sale-x2'])
    expect(filterTimeline(rows, 'mercadopago').map((r) => r.key)).toEqual(['c-c1', 'm-m2'])
  })
})

describe('routeLabel', () => {
  it('dice de qué cuenta sale, o el pasaje origen → destino', () => {
    expect(routeLabel(movement({ method: 'transfer' }))).toBe('de Transferencia')
    expect(
      routeLabel(movement({ kind: 'transfer', method: 'transfer', to_method: 'mercadopago' })),
    ).toBe('Transferencia → Mercado Pago')
  })
})
