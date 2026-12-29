import { describe, expect, it } from 'vitest'
import {
  clampCopies,
  expandLabels,
  LABEL_SIZES,
  pageCss,
  productUrl,
} from './labels'

const vaso = {
  productId: 'a',
  name: 'Vaso',
  slug: 'vaso-camiseta',
  price: 22000,
}
const mate = { productId: 'b', name: 'Mate', slug: 'mate', price: 9900 }

describe('labels', () => {
  it('el QR lleva a la ficha de la tienda', () => {
    expect(productUrl('vaso-camiseta')).toBe(
      'https://www.global3d.com.ar/p/vaso-camiseta',
    )
  })

  it('una entrada por etiqueta que sale', () => {
    const out = expandLabels([
      { product: vaso, copies: 2 },
      { product: mate, copies: 1 },
    ])
    expect(out.map((p) => p.name)).toEqual(['Vaso', 'Vaso', 'Mate'])
  })

  it('las copias se acotan entre 1 y 99', () => {
    expect(clampCopies(0)).toBe(1)
    expect(clampCopies(250)).toBe(99)
    expect(clampCopies(2.6)).toBe(3)
    expect(clampCopies(Number.NaN)).toBe(1)
  })

  it('el rollo usa el tamaño de la etiqueta como página; la hoja, A4', () => {
    const size = LABEL_SIZES.find((s) => s.id === '50x30')!
    expect(pageCss('rollo', size)).toContain('size: 50mm 30mm')
    expect(pageCss('hoja', size)).toContain('size: A4')
  })
})
