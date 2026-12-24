import { describe, expect, it } from 'vitest'
import type { FilamentColor, FilamentLine } from './filaments'
import {
  colorName,
  filamentUse,
  grams,
  incompleteOrders,
  project,
  shoppingList,
  shortDate,
  type PendingPiece,
} from './projection'

function color(id: string, patch: Partial<FilamentColor> = {}): FilamentColor {
  return {
    id,
    line_id: 'l1',
    name: 'Rojo',
    swatch: '#d00',
    finish: 'Estándar',
    price: null,
    stock: 0,
    stock_refill: null,
    spool_available: true,
    min_stock: 1,
    position: 0,
    open_grams: 0,
    open_checked_at: null,
    created_at: '',
    updated_at: '',
    ...patch,
  }
}

function line(
  brand: string,
  colors: FilamentColor[],
  material = 'PLA',
): FilamentLine {
  return {
    id: brand,
    brand,
    name: material,
    material,
    presentation: 'spool',
    price: null,
    refill_price: null,
    accent: null,
    position: 0,
    created_at: '',
    updated_at: '',
    colors,
  }
}

let seq = 0
function piece(patch: Partial<PendingPiece> = {}): PendingPiece {
  seq += 1
  return {
    id: `p${seq}`,
    label: 'Cabeza',
    color: 'rojo',
    filamentColorId: null,
    units: 10,
    grams: 100,
    orderId: `o${seq}`,
    customer: 'Ana',
    item: 'Vaso',
    due: '2026-12-28',
    urgent: false,
    waiting: false,
    ...patch,
  }
}

const options = { marginPct: 0, includeWaiting: false }

describe('colorName', () => {
  it('ignores case, accents and feminine endings', () => {
    expect(colorName('  Rojá ')).toBe('rojo')
    expect(colorName('NEGRA')).toBe('negro')
    expect(colorName('Rosa')).toBe('rosa')
    expect(colorName('Verde  manzana')).toBe('verde manzana')
  })
})

describe('project', () => {
  it('adds up every brand of a color and asks for the missing spools', () => {
    const lines = [
      line('3N3', [color('a', { stock: 1 })]),
      line('Elegoo', [color('b', { open_grams: 300 })]),
    ]
    const p = project(
      lines,
      [piece({ units: 30 }), piece({ color: 'Roja', units: 5 })],
      options,
    )
    expect(p.demands).toHaveLength(1)
    const d = p.demands[0]
    expect(d.needGrams).toBe(3500)
    expect(d.availableGrams).toBe(1300)
    expect(d.toBuy).toBe(3)
    expect(d.status).toBe('buy')
    expect(d.stock.map((s) => s.line)).toEqual(['3N3 PLA', 'Elegoo PLA'])
    expect(p.spoolsToBuy).toBe(3)
  })

  it('applies the failure margin', () => {
    const lines = [line('3N3', [color('a', { stock: 1 })])]
    const p = project(lines, [piece({ units: 10 })], {
      marginPct: 10,
      includeWaiting: false,
    })
    expect(p.demands[0].needGrams).toBe(1100)
    expect(p.demands[0].toBuy).toBe(1)
  })

  it('says when the stock runs out, urgent orders first', () => {
    const lines = [line('3N3', [color('a', { stock: 1 })])]
    const p = project(
      lines,
      [
        piece({ units: 6, due: '2026-12-24' }),
        piece({ units: 6, due: '2026-12-30' }),
        piece({ units: 6, due: '2027-01-05', urgent: true }),
      ],
      options,
    )
    expect(p.demands[0].runsOut).toBe('2026-12-24')
  })

  it('marks tight and ok colors', () => {
    const lines = [
      line('3N3', [
        color('a', { stock: 1 }),
        color('n', { name: 'Negro', stock: 5 }),
      ]),
    ]
    const p = project(
      lines,
      [piece({ units: 5 }), piece({ color: 'negro', units: 5 })],
      options,
    )
    expect(p.demands.map((d) => [d.name, d.status])).toEqual([
      ['Rojo', 'tight'],
      ['Negro', 'ok'],
    ])
    expect(p.spoolsToBuy).toBe(0)
  })

  it('asks for a spool when there is none, even without weights', () => {
    const p = project(
      [line('3N3', [color('a')])],
      [piece({ grams: null, due: '2026-12-26' })],
      options,
    )
    expect(p.demands[0]).toMatchObject({
      toBuy: 1,
      unknownUnits: 10,
      needGrams: 0,
      runsOut: '2026-12-26',
    })
  })

  it('cannot tell without weights when there is stock', () => {
    const p = project(
      [line('3N3', [color('a', { stock: 2 })])],
      [piece({ grams: null })],
      options,
    )
    expect(p.demands[0].status).toBe('unknown')
    expect(p.demands[0].toBuy).toBe(0)
    expect(p.unknownUnits).toBe(10)
  })

  it('keeps materials and special finishes apart', () => {
    const lines = [
      line('3N3', [color('a', { stock: 2 })]),
      line('Seda', [color('s', { finish: 'Silk', stock: 4 })], 'PLA especial'),
      line('Grilon', [color('g', { stock: 7 })], 'PETG'),
    ]
    const p = project(
      lines,
      [
        piece({ units: 1 }),
        piece({ units: 1, filamentColorId: 's' }),
        piece({ units: 1, filamentColorId: 'g' }),
      ],
      options,
    )
    expect(p.demands.map((d) => [d.name, d.material, d.spools]).sort()).toEqual(
      [
        ['Rojo Silk', 'PLA', 4],
        ['Rojo', 'PETG', 7],
        ['Rojo', 'PLA', 2],
      ],
    )
  })

  it('matches a finish named in the color', () => {
    const lines = [
      line('3N3', [
        color('f', { name: 'Amarillo Fluo', finish: 'Fluo', stock: 2 }),
      ]),
    ]
    const p = project(lines, [piece({ color: 'amarillo fluo' })], options)
    expect(p.demands[0].spools).toBe(2)
  })

  it('suggests close catalog colors when the name does not exist', () => {
    const lines = [
      line('3N3', [
        color('p', { name: 'Gris Plomo', stock: 1 }),
        color('c', { name: 'Gris Acero', stock: 3 }),
      ]),
    ]
    const d = project(lines, [piece({ color: 'gris' })], options).demands[0]
    expect(d.inCatalog).toBe(false)
    expect(d.similar.map((s) => s.name)).toEqual(['Gris Acero', 'Gris Plomo'])
    expect(d.toBuy).toBe(1)
  })

  it('never asks to buy for pieces to paint or without color', () => {
    const p = project(
      [],
      [piece({ color: 'Para pintar' }), piece({ color: null })],
      options,
    )
    expect(p.demands.map((d) => d.status)).toEqual(['other', 'other'])
    expect(p.spoolsToBuy).toBe(0)
  })

  it('leaves waiting orders out unless asked', () => {
    const lines = [line('3N3', [color('a', { stock: 1 })])]
    const pieces = [piece({ units: 3 }), piece({ units: 20, waiting: true })]
    const out = project(lines, pieces, options)
    expect(out.units).toBe(3)
    expect(out.waitingUnits).toBe(20)
    const all = project(lines, pieces, { ...options, includeWaiting: true })
    expect(all.units).toBe(23)
    expect(all.spoolsToBuy).toBe(2)
  })

  it('groups weights by product and part', () => {
    const p = project(
      [],
      [
        piece({ id: 'x', grams: 20 }),
        piece({ id: 'y', grams: null }),
        piece({ id: 'z', label: 'Base', grams: 5 }),
      ],
      options,
    )
    expect(p.demands[0].weights).toMatchObject([
      { label: 'Cabeza', units: 20, missing: true, grams: null, taskId: 'y' },
      { label: 'Base', units: 10, missing: false, grams: 5 },
    ])
  })

  it('treats a negative open spool as empty', () => {
    const p = project(
      [line('3N3', [color('a', { open_grams: -200 })])],
      [piece()],
      options,
    )
    expect(p.demands[0].availableGrams).toBe(0)
  })
})

describe('texts', () => {
  it('formats weights and dates', () => {
    expect(grams(850)).toBe('850 g')
    expect(grams(2400)).toBe('2,4 kg')
    expect(shortDate('2026-01-05')).toBe('5/1')
  })

  it('writes the shopping list', () => {
    const p = project(
      [line('3N3', [color('a')])],
      [piece({ units: 15 })],
      options,
    )
    expect(shoppingList(p)).toBe(
      'Filamento a comprar (2 bobinas):\n• 2 × Rojo (PLA) — 1 kg',
    )
    expect(shoppingList(project([], [], options))).toBe('')
  })
})

describe('con archivo laminado', () => {
  const opts = { marginPct: 0, includeWaiting: false }
  const plate = { type: 'PLA', color: '#ff0000' }
  const lines = [line('Marca', [color('c1', { stock: 1 })])]
  it('suma por filamento elegido y aparta lo que no tiene ninguno', () => {
    const p = project(
      lines,
      [
        piece({
          plate,
          color: null,
          filamentColorId: 'c1',
          units: 2,
          grams: 300,
        }),
        piece({ plate, color: null, units: 1.5, grams: 100 }),
      ],
      opts,
    )
    expect(p.demands.map((d) => [d.name, d.needGrams, d.weights])).toEqual([
      ['Rojo', 600, []],
      ['Sin asignar', 150, []],
    ])
  })
  it('filtra por entrega y los atrasados entran siempre', () => {
    const p = project(
      lines,
      [
        piece({ due: '2026-12-01', units: 1 }),
        piece({ due: '2026-12-28', units: 1 }),
        piece({ due: '2026-12-29', units: 1 }),
      ],
      { ...opts, until: '2026-12-28' },
    )
    expect(p.needGrams).toBe(200)
  })
  it('lista los pedidos que no se conocen enteros', () => {
    const list = incompleteOrders([
      piece({ orderId: 'a', grams: null }),
      piece({ orderId: 'b', partial: true }),
      piece({ orderId: 'c' }),
      piece({ orderId: 'c', grams: null }),
      piece({ orderId: 'd', grams: null, waiting: true }),
    ])
    expect(list.map((o) => [o.id, o.reason])).toEqual([
      ['a', 'unweighed'],
      ['b', 'partial'],
    ])
  })
  it('lo libre es lo que dejan los otros pedidos', () => {
    const others = [piece({ filamentColorId: 'c1', units: 4, grams: 100 })]
    expect(filamentUse(lines, others, 'c1', 320, 0)).toEqual({
      freeGrams: 600,
      toBuy: 0,
    })
    // El margen por fallas también cuenta para los otros: 1000 − 440.
    expect(filamentUse(lines, others, 'c1', 600, 10)).toEqual({
      freeGrams: 560,
      toBuy: 1,
    })
    expect(filamentUse(lines, [], 'c1', 1000, 0)).toEqual({
      freeGrams: 1000,
      toBuy: 0,
    })
  })
})
