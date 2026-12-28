import { describe, expect, it } from 'vitest'
import { plannedPlates, type ProductPlate } from './productPlates'

const plate: ProductPlate = {
  id: 'pp',
  saved: true,
  fileName: 'vaso.3mf',
  plateIndex: 1,
  copies: 1,
  doneCopies: 0,
  seconds: 3600,
  grams: 100,
  printerModel: null,
  filaments: [],
  thumbnail: null,
  thumbnailPath: null,
  units: 4,
}
const byProduct = new Map([['vaso', [plate]]])

describe('plannedPlates', () => {
  it('redondea las copias hacia arriba', () => {
    const [planned] = plannedPlates(
      [{ product: 'Vaso', productId: 'vaso', quantity: 10 }],
      byProduct,
    )
    expect(planned.copies).toBe(3)
    expect(planned.saved).toBe(false)
    expect(planned.id).not.toBe('pp')
  })

  it('no arma nada si un ítem no tiene placas', () => {
    expect(
      plannedPlates(
        [
          { product: 'Vaso', productId: 'vaso', quantity: 1 },
          { product: 'Otro', productId: null, quantity: 1 },
        ],
        byProduct,
      ),
    ).toEqual([])
  })
})
