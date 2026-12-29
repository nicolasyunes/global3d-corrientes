import { describe, expect, it } from 'vitest'
import {
  describeChange,
  newPrice,
  parseSigned,
  previewRows,
  type BulkProduct,
} from './bulkPrice'

describe('parseSigned', () => {
  it.each([
    ['10', 10],
    ['-5', -5],
    ['7,5', 7.5],
    ['+3', 3],
  ])('%s → %s', (raw, want) => expect(parseSigned(raw)).toBe(want))
  it.each(['', '  ', 'abc', '1.2.3', '--4'])('%j → null', (raw) =>
    expect(parseSigned(raw)).toBeNull(),
  )
})

describe('newPrice', () => {
  it('porcentaje redondeado al más cercano', () => {
    expect(newPrice(22000, 'pct', 10, 100)).toBe(24200)
    expect(newPrice(3900, 'pct', 10, 100)).toBe(4300) // 4290 → 4300
    expect(newPrice(3900, 'pct', 10, 1)).toBe(4290)
  })
  it('monto fijo, que puede bajar', () => {
    expect(newPrice(5000, 'fijo', 500, 100)).toBe(5500)
    expect(newPrice(5000, 'fijo', -300, 100)).toBe(4700)
  })
  it('nunca queda negativo', () => {
    expect(newPrice(1000, 'fijo', -5000, 1)).toBe(0)
  })
})

describe('previewRows', () => {
  const products: BulkProduct[] = [
    { id: 'a', name: 'Vaso', base_price: 22000, active: true },
    { id: 'b', name: 'Sin precio', base_price: null, active: true },
    { id: 'c', name: 'Cero', base_price: 0, active: true },
    { id: 'd', name: 'Llavero', base_price: 40, active: false },
  ]

  it('deja afuera lo que no tiene precio', () => {
    expect(previewRows(products, 'pct', 10, 100).map((r) => r.id)).toEqual([
      'a',
      'd',
    ])
  })
  it('marca como inválido lo que no cambia o queda en 0', () => {
    const rows = previewRows(products, 'pct', 10, 100)
    expect(rows[0]).toMatchObject({ old: 22000, next: 24200, valid: true })
    // 40 + 10 % = 44 → redondeado a $100 queda en 0: no se aplica.
    expect(rows[1]).toMatchObject({ old: 40, next: 0, valid: false })
  })
  it('sin valor, nada cambia', () => {
    expect(previewRows(products, 'pct', null, 100).every((r) => !r.valid)).toBe(
      true,
    )
  })
})

describe('describeChange', () => {
  it('se lee fácil', () => {
    expect(describeChange('pct', 10)).toBe('+10 %')
    expect(describeChange('pct', -5)).toBe('−5 %')
    expect(describeChange('fijo', 500)).toBe('+$500')
  })
})
