import { describe, expect, it } from 'vitest'
import type { FilamentLine } from '@/features/filaments/filaments'
import { platePieces } from '@/features/filaments/projection.api'
import { progressOfOrder } from './capacity.api'
import {
  assignColor,
  closestFilament,
  nextHours,
  plateColors,
  platesGroup,
  platesHours,
  type PlateDraft,
} from './plates'

const plate = (patch: Partial<PlateDraft> = {}): PlateDraft => ({
  id: 'p',
  saved: false,
  fileName: 'a.3mf',
  plateIndex: 1,
  copies: 1,
  doneCopies: 0,
  seconds: 3600,
  grams: 100,
  printerModel: 'C12',
  filaments: [
    { type: 'PLA', color: '#ff0000', grams: 60, filament_color_id: null },
    { type: 'PLA', color: '#0000ff', grams: 40, filament_color_id: null },
  ],
  thumbnail: null,
  thumbnailPath: null,
  ...patch,
})

it('horas, copias y corrección a mano', () => {
  const one = [plate()]
  const two = [plate({ copies: 2 }), plate({ seconds: 1800 })]
  expect(platesHours([])).toBeNull()
  expect(platesHours(two)).toBe(2.5)
  expect(nextHours('', [], one)).toBe('1')
  expect(nextHours('1', one, two)).toBe('2,5')
  expect(nextHours('7', one, two)).toBe('7')
  expect(nextHours('1', one, [])).toBe('')
})

it('tipo de máquina', () => {
  expect(platesGroup([plate()])).toBe('multicolor')
  expect(
    platesGroup([plate(), plate({ printerModel: 'Elegoo Neptune 4 Max' })]),
  ).toBe('cama_grande')
  expect(platesGroup([plate({ printerModel: 'Otra' })])).toBeNull()
})

it('junta los colores de todas las placas', () => {
  const plates = assignColor(
    [plate({ copies: 3, doneCopies: 1 }), plate()],
    'PLA|#ff0000',
    'c1',
  )
  expect(plateColors(plates)).toMatchObject([
    { color: '#ff0000', grams: 240, pendingGrams: 180, filamentId: 'c1' },
    { color: '#0000ff', grams: 160, pendingGrams: 120, filamentId: null },
  ])
})

it('propone el filamento más parecido del mismo material', () => {
  const line = (material: string, colors: [string, string, number][]) =>
    ({
      brand: 'M',
      name: material,
      material,
      colors: colors.map(([id, swatch, stock]) => ({
        id,
        name: id,
        swatch,
        stock,
        stock_refill: null,
      })),
    }) as unknown as FilamentLine
  const lines = [
    line('PETG', [['petg', '#ff0000', 5]]),
    line('PLA', [
      ['oscuro', '#990000', 5],
      ['sin', '#fe0000', 0],
      ['con', '#fe0000', 2],
    ]),
  ]
  expect(closestFilament(lines, { type: 'PLA', color: '#ff0000' })?.id).toBe(
    'con',
  )
  expect(closestFilament(lines, { type: 'PETG', color: '#ff0000' })?.id).toBe(
    'petg',
  )
  expect(closestFilament(lines, { type: 'TPU', color: '#ff0000' })).toBeNull()
})

describe('avance', () => {
  const task = (quantity_done: number, quantity_total: number) => ({
    quantity_done,
    quantity_total,
  })
  it('manda lo que esté más adelantado: piezas o placas', () => {
    const plates = [{ copies: 4, done_copies: 2, print_seconds: 100 }]
    expect(progressOfOrder([task(1, 10)], plates)).toEqual({
      done: 200,
      total: 400,
    })
    expect(progressOfOrder([task(9, 10)], plates)).toEqual({
      done: 9,
      total: 10,
    })
    expect(progressOfOrder([], [])).toEqual({ done: 0, total: 0 })
  })
  it('la previsión descuenta las copias hechas, sin contar dos veces', () => {
    const row = {
      id: 'x',
      order_id: 'o',
      file_name: 'a.3mf',
      plate_index: 1,
      copies: 4,
      done_copies: 1,
      filaments: [
        { type: 'PLA', color: '#ff0000', grams: 60, filament_color_id: 'c1' },
      ],
      orders: {
        due_date: '2026-12-30',
        urgent: false,
        waiting_reason: null,
        customers: { name: 'Ana' },
        title: 'Llavero',
        plates_complete: false,
        order_production_tasks: [task(5, 10)],
      },
    }
    expect(platePieces([row])).toMatchObject([
      { units: 2, grams: 60, filamentColorId: 'c1', partial: true },
    ])
    expect(platePieces([{ ...row, done_copies: 4 }])).toEqual([])
  })
})
