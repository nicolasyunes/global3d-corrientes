import { describe, expect, it } from 'vitest'
import { promisesYearEnd, showYearEndBand } from './season'

describe('season', () => {
  it('promete entrega antes de fin de año hasta el 20 de diciembre', () => {
    expect(promisesYearEnd(new Date(2026, 10, 1))).toBe(true)
    expect(promisesYearEnd(new Date(2026, 11, 20))).toBe(true)
    expect(promisesYearEnd(new Date(2026, 11, 21))).toBe(false)
    expect(promisesYearEnd(new Date(2027, 0, 5))).toBe(false)
    expect(promisesYearEnd(new Date(2026, 9, 31))).toBe(false)
  })

  it('muestra el bloque de fin de año en noviembre y diciembre', () => {
    expect(showYearEndBand(new Date(2026, 10, 15))).toBe(true)
    expect(showYearEndBand(new Date(2026, 11, 31))).toBe(true)
    expect(showYearEndBand(new Date(2027, 0, 1))).toBe(false)
    expect(showYearEndBand(new Date(2026, 5, 1))).toBe(false)
  })
})
