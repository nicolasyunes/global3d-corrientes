import { describe, expect, it } from 'vitest'
import { filterProducts, stockLevel } from './list'
import type { ProductRow } from './products.api'

function product(overrides: Partial<ProductRow>): ProductRow {
  return {
    id: 'id',
    name: 'Taza térmica',
    description: null,
    base_price: 1000,
    stock_quantity: 10,
    image_url: null,
    active: true,
    ship_box: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    updated_by: null,
    sell_web: true,
    sell_ml: true,
    sell_instagram: true,
    unit_cost: null,
    ...overrides,
  }
}

describe('stockLevel', () => {
  it('is "out" at zero or below', () => {
    expect(stockLevel(product({ stock_quantity: 0 }))).toBe('out')
  })

  it('is "low" below the threshold but above zero', () => {
    expect(stockLevel(product({ stock_quantity: 1 }))).toBe('low')
    expect(stockLevel(product({ stock_quantity: 4 }))).toBe('low')
  })

  it('is "ok" at or above the threshold', () => {
    expect(stockLevel(product({ stock_quantity: 5 }))).toBe('ok')
    expect(stockLevel(product({ stock_quantity: 50 }))).toBe('ok')
  })
})

describe('filterProducts', () => {
  it('returns everything when the filter is empty', () => {
    const products = [product({ id: 'a' }), product({ id: 'b' })]
    expect(
      filterProducts(products, {
        query: '',
        activeOnly: false,
      }),
    ).toHaveLength(2)
  })

  it('matches the query against name case-insensitively', () => {
    const products = [
      product({ id: 'a', name: 'Llavero Zelda' }),
      product({ id: 'b', name: 'Taza térmica' }),
    ]
    const result = filterProducts(products, {
      query: 'zelda',
      activeOnly: false,
    })
    expect(result.map((p) => p.id)).toEqual(['a'])
  })

  it('matches the query against description too', () => {
    const products = [
      product({ id: 'a', name: 'Producto', description: 'Edición especial' }),
      product({ id: 'b', name: 'Otro', description: null }),
    ]
    const result = filterProducts(products, {
      query: 'especial',
      activeOnly: false,
    })
    expect(result.map((p) => p.id)).toEqual(['a'])
  })

  it('busca por palabras en cualquier orden, sin acentos ni mayúsculas', () => {
    const products = [
      product({ id: 'a', name: 'Vaso camiseta 650 ml BOCA' }),
      product({ id: 'b', name: 'Vaso Camiseta 650 ml RIVER' }),
      product({ id: 'c', name: 'Vaso Camiseta 650ml Mandiyú' }),
    ]
    const ids = (query: string) =>
      filterProducts(products, { query, activeOnly: false }).map((p) => p.id)
    expect(ids('vaso boca')).toEqual(['a'])
    expect(ids('boca 650')).toEqual(['a'])
    expect(ids('MANDIYU')).toEqual(['c'])
    expect(ids('vaso camiseta')).toEqual(['a', 'b', 'c'])
    expect(ids('vaso talleres')).toEqual([])
  })

  it('excludes inactive products when activeOnly is set', () => {
    const products = [
      product({ id: 'a', active: true }),
      product({ id: 'b', active: false }),
    ]
    const result = filterProducts(products, {
      query: '',
      activeOnly: true,
    })
    expect(result.map((p) => p.id)).toEqual(['a'])
  })
})
