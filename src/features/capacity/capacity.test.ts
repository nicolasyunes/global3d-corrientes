import { describe, expect, it } from 'vitest'
import {
  checkDate,
  closingTime,
  commitments,
  dayName,
  DEFAULT_CONFIG,
  hoursText,
  isStaffed,
  nextStaffed,
  occupancy,
  orderHours,
  parseHours,
  pendingHours,
  printBy,
  startBy,
  suggestDate,
  type LoadOrder,
} from './capacity'

const cfg = DEFAULT_CONFIG

let n = 0
const order = (patch: Partial<LoadOrder> = {}): LoadOrder => ({
  id: `o${++n}`,
  status: 'new',
  due_date: '2026-12-30',
  waiting_reason: null,
  flexible: false,
  pp_sand: false,
  pp_paint: false,
  print_size: null,
  print_hours: null,
  machine_group: 'multicolor',
  ...patch,
})
const midnight = new Date(2026, 11, 28) // lunes
const work = (orders: LoadOrder[], now = midnight) =>
  commitments(orders, {}, now, cfg)

describe('horas de un pedido', () => {
  it('usa las reales, después el tamaño y si no Mediano', () => {
    expect(
      orderHours(order({ print_hours: 12.5, print_size: 'chico' }), cfg),
    ).toBe(12.5)
    expect(orderHours(order({ print_size: 'grande' }), cfg)).toBe(20)
    expect(orderHours(order(), cfg)).toBe(8)
  })
  it('descuenta lo impreso y no cuenta lo que ya pasó la impresión', () => {
    expect(pendingHours(order(), { done: 1, total: 4 }, cfg)).toBe(6)
    expect(pendingHours(order(), { done: 5, total: 4 }, cfg)).toBe(0)
    expect(pendingHours(order(), { done: 0, total: 0 }, cfg)).toBe(8)
    for (const status of [
      'post_processing',
      'finished',
      'delivered',
      'cancelled',
    ])
      expect(pendingHours(order({ status }), undefined, cfg)).toBe(0)
  })
})

describe('compromisos', () => {
  it('impreso para el día anterior, o dos antes con posprocesado', () => {
    expect(printBy(order({ due_date: '2027-01-01' }))).toBe('2026-12-31')
    expect(printBy(order({ due_date: '2027-01-01', pp_paint: true }))).toBe(
      '2026-12-30',
    )
  })
  it('lo atrasado ocupa desde hoy; en espera y sin apuro no cuentan', () => {
    const list = work([
      order({ due_date: '2026-12-01' }),
      order({ waiting_reason: 'Falta que confirme' }),
      order({ flexible: true }),
    ])
    expect(list.map((c) => c.by)).toEqual(['2026-12-28'])
  })
  it('empezar antes del', () => {
    expect(startBy('2026-12-30', 24)).toBe('2026-12-30')
    expect(startBy('2026-12-30', 45)).toBe('2026-12-29')
    expect(startBy('2027-01-01', 0.5)).toBe('2027-01-01')
  })
})

describe('fecha posible', () => {
  it('el ejemplo de la especificación', () => {
    // 60 h para mañana; 2 días × 79,2 h.
    const list = work([order({ due_date: '2026-12-30', print_hours: 60 })])
    expect(
      occupancy('2026-12-29', 'multicolor', list, midnight, cfg),
    ).toBeCloseTo(60 / 158.4)
    expect(
      checkDate(
        { due: '2026-12-30', hours: 20, group: 'multicolor', post: false },
        list,
        midnight,
        cfg,
      ),
    ).toBe('ok')
  })
  it('acepta justo hasta el tope y no más', () => {
    const request = {
      due: '2026-12-29',
      group: 'multicolor' as const,
      post: false,
    }
    const list = work([order({ due_date: '2026-12-29', print_hours: 60 })])
    expect(checkDate({ ...request, hours: 7.3 }, list, midnight, cfg)).toBe(
      'ok',
    )
    expect(checkDate({ ...request, hours: 7.4 }, list, midnight, cfg)).toBe(
      'full',
    )
  })
  it('no promete lo que no da el tiempo en una máquina', () => {
    const base = { group: 'multicolor' as const, post: false }
    expect(
      checkDate({ ...base, due: '2026-12-28', hours: 1 }, [], midnight, cfg),
    ).toBe('time')
    expect(
      checkDate({ ...base, due: '2026-12-29', hours: 25 }, [], midnight, cfg),
    ).toBe('time')
  })
  it('no atrasa lo ya prometido para después', () => {
    const list = work([order({ due_date: '2026-12-30', print_hours: 130 })])
    expect(
      checkDate(
        { due: '2026-12-29', hours: 10, group: 'multicolor', post: false },
        list,
        midnight,
        cfg,
      ),
    ).toBe('full')
    // El otro grupo de máquinas no se entera.
    expect(
      checkDate(
        { due: '2026-12-29', hours: 10, group: 'cama_grande', post: false },
        list,
        midnight,
        cfg,
      ),
    ).toBe('ok')
  })
  it('sugiere la primera de lunes a sábado', () => {
    const request = { hours: 8, group: 'multicolor' as const, post: false }
    expect(suggestDate(request, [], midnight, cfg)).toBe('2026-12-29')
    // Sábado a la noche: domingo no se entrega.
    expect(suggestDate(request, [], new Date(2027, 0, 2, 12), cfg)).toBe(
      '2027-01-04',
    )
  })
  it('sin máquinas no hay fecha', () => {
    const none = { ...cfg, machines: { multicolor: 0, cama_grande: 0 } }
    expect(
      suggestDate(
        { hours: 1, group: 'multicolor', post: false },
        [],
        midnight,
        none,
      ),
    ).toBeNull()
  })
  it('al editar no se cuenta a sí mismo', () => {
    const o = order({ print_hours: 60 })
    expect(commitments([o], {}, midnight, cfg, o.id)).toEqual([])
  })
})

describe('horario con gente', () => {
  it('sabe cuándo hay alguien', () => {
    expect(isStaffed(new Date(2026, 11, 28, 9), cfg)).toBe(true)
    expect(isStaffed(new Date(2026, 11, 28, 21), cfg)).toBe(false)
    expect(isStaffed(new Date(2026, 11, 27, 12), cfg)).toBe(false)
  })
  it('próximo momento con gente saltea el domingo', () => {
    expect(nextStaffed(new Date(2026, 11, 26, 23), cfg)).toEqual(
      new Date(2026, 11, 28, 9),
    )
    expect(nextStaffed(new Date(2026, 11, 28, 3), cfg)).toEqual(
      new Date(2026, 11, 28, 9),
    )
    expect(closingTime(new Date(2026, 11, 28, 10), cfg)).toEqual(
      new Date(2026, 11, 28, 21),
    )
  })
})

it('textos', () => {
  expect(dayName('2027-01-04', '2026-12-28')).toBe('lunes 4/1')
  expect(dayName('2026-12-31', '2026-12-28')).toBe('jueves 31')
  expect(hoursText(0.5)).toBe('30 min')
  expect(hoursText(20.57)).toBe('20,6 h')
  expect(parseHours('12,55')).toBe(12.6)
  expect(parseHours('0')).toBeNull()
  expect(parseHours('abc')).toBeNull()
})
