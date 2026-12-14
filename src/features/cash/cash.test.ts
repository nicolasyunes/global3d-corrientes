import { describe, expect, it } from 'vitest'
import {
  bucketOf,
  cashOutTotal,
  countChanged,
  differenceTone,
  entryHref,
  methodTotals,
  timeline,
  type CashCount,
  type CashEntry,
  type CashMovement,
} from './cash'

const entry = (p: Partial<CashEntry>): CashEntry => ({
  at: '2026-11-19T12:00:00Z',
  source: 'sale',
  ref_id: 'r1',
  order_id: null,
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
  operator_id: null,
  voided_at: null,
  void_reason: null,
  ...p,
})
const count = (p: Partial<CashCount>): CashCount => ({
  id: 'c1',
  at: '2026-11-19T14:00:00Z',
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
