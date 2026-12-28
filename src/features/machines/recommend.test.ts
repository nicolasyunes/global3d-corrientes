import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG as cfg } from '@/features/capacity/capacity'
import type { QueueOrder } from '@/features/capacity/capacity.api'
import type { PlateDraft } from '@/features/capacity/plates'
import {
  autoMode,
  buildJobs,
  measuredUse,
  nextLoaded,
  planMachines,
  rank,
  type Context,
  type Job,
  type Machine,
} from './recommend'

const morning = new Date(2026, 11, 28, 10) // lunes 10:00
const ctx = (patch: Partial<Context> = {}): Context => ({
  now: morning,
  mode: 'now',
  cfg,
  stock: new Map([
    ['rojo', 1000],
    ['azul', 1000],
  ]),
  ...patch,
})
const m: Machine = { id: 'm1', group: 'multicolor', loaded: ['rojo'] }
const job = (key: string, patch: Partial<Job> = {}): Job => ({
  key,
  kind: 'plate',
  orderId: key,
  plateId: key,
  productId: null,
  label: key,
  detail: '',
  hours: 2,
  estimated: false,
  group: 'multicolor',
  start: '2027-01-05',
  urgent: false,
  flexible: false,
  copies: 1,
  quantity: 1,
  filaments: [],
  thumbnailPath: null,
  ...patch,
})
const keys = (jobs: Job[], c = ctx(), machine = m) =>
  rank(machine, jobs, c).map((o) => o.job.key)

describe('orden', () => {
  it('urgente, lo que hay que empezar hoy, con fecha, sin apuro y stock', () => {
    expect(
      keys([
        job('stock', { kind: 'stock', start: null }),
        job('flex', { flexible: true }),
        job('fecha'),
        job('hoy', { start: '2026-12-28' }),
        job('urgente', { urgent: true }),
      ]),
    ).toEqual(['urgente', 'hoy', 'fecha', 'flex', 'stock'])
  })
  it('solo máquinas compatibles y con filamento suficiente', () => {
    expect(
      keys([
        job('grande', { group: 'cama_grande' }),
        job('falta', {
          filaments: [
            { id: 'rojo', grams: 600 },
            { id: 'rojo', grams: 600 },
          ],
        }),
        job('sin-elegir', { filaments: [{ id: null, grams: 5000 }] }),
        job('ok', { filaments: [{ id: 'azul', grams: 900 }] }),
      ]).sort(),
    ).toEqual(['ok', 'sin-elegir'])
  })
  it('primero lo que termina con gente, después lo que no cambia colores', () => {
    expect(
      keys([
        job('madrugada', { hours: 12, start: '2026-12-28' }),
        job('azul', {
          hours: 3,
          start: '2026-12-28',
          filaments: [{ id: 'azul', grams: 1 }],
        }),
        job('rojo', {
          hours: 3,
          start: '2026-12-28',
          filaments: [{ id: 'rojo', grams: 1 }],
        }),
      ]),
    ).toEqual(['rojo', 'azul', 'madrugada'])
  })
  it('de día guarda los largos para la noche', () => {
    const jobs = [
      job('largo', { hours: 10, start: '2027-01-02' }),
      job('corto', { start: '2027-01-08' }),
    ]
    expect(keys(jobs)).toEqual(['corto', 'largo'])
    // De noche: 21:00 + 12 h = 9:00, justo cuando abren.
    expect(
      keys([...jobs, job('noche', { hours: 12 })], ctx({ mode: 'night' }))[0],
    ).toBe('noche')
  })
})

it('modo automático según el horario', () => {
  expect(autoMode(morning, cfg)).toBe('now')
  expect(autoMode(new Date(2026, 11, 28, 18), cfg)).toBe('night')
  expect(autoMode(new Date(2026, 11, 27, 12), cfg)).toBe('night')
})

it('reparte entre las máquinas sin repetir ni gastar dos veces el filamento', () => {
  const use = [{ id: 'rojo', grams: 700 }]
  const plan = planMachines(
    [m, { ...m, id: 'm2' }, { ...m, id: 'm3' }],
    [
      job('a', { urgent: true, filaments: use }),
      job('b', { filaments: use }),
      job('c', { copies: 2, start: '2027-01-09' }),
    ],
    ctx(),
  )
  expect([...plan.values()].map((o) => o[0]?.job.key)).toEqual(['a', 'c', 'c'])
})

describe('trabajos', () => {
  const order = (id: string, patch: Partial<QueueOrder> = {}): QueueOrder => ({
    id,
    status: 'new',
    due_date: '2026-12-31',
    waiting_reason: null,
    flexible: false,
    pp_sand: false,
    pp_paint: false,
    print_size: null,
    print_hours: null,
    machine_group: 'multicolor',
    title: id,
    customer: 'Ana',
    urgent: false,
    waitingPieces: true,
    ...patch,
  })
  const plate = (id: string, patch: Partial<PlateDraft> = {}): PlateDraft => ({
    id,
    saved: true,
    fileName: 'a.3mf',
    plateIndex: 1,
    copies: 3,
    doneCopies: 1,
    seconds: 7200,
    grams: 10,
    printerModel: null,
    filaments: [],
    thumbnail: null,
    thumbnailPath: null,
    ...patch,
  })
  const running = (orderId: string, plateId: string | null = null) => ({
    orderId,
    plateId,
    productId: null,
    filaments: [],
  })
  it('una por placa pendiente; el pedido entero si no hay archivo', () => {
    const jobs = buildJobs(
      [
        order('con'),
        order('sin'),
        order('en-marcha', { waitingPieces: false }),
        order('espera', { waiting_reason: 'x' }),
      ],
      {},
      new Map([['con', [plate('p1'), plate('p2', { doneCopies: 3 })]]]),
      [],
      [running('con', 'p1')],
      cfg,
    )
    expect(jobs.map((j) => [j.key, j.copies, j.hours, j.estimated])).toEqual([
      ['p1', 1, 2, false],
      ['sin', 1, 8, true],
    ])
  })
  it('no repite un pedido que ya está en una máquina', () => {
    expect(
      buildJobs([order('sin')], {}, new Map(), [], [running('sin')], cfg),
    ).toEqual([])
  })
  it('el relleno necesita saber cuánto tarda', () => {
    const last = { hours: 4, quantity: 3, group: 'multicolor' as const }
    const jobs = buildJobs(
      [],
      {},
      new Map(),
      [
        { id: 'x', name: 'Mate', sold: 9, last },
        { id: 'y', name: 'Vaso', sold: 5, last: null },
      ],
      [],
      cfg,
    )
    expect(jobs).toMatchObject([
      { key: 'x', kind: 'stock', quantity: 3, hours: 4 },
    ])
  })
})

it('colores que quedan puestos', () => {
  const four = { ...m, loaded: ['a', 'b', 'c', 'd'] }
  expect(nextLoaded(four, [{ id: 'x', grams: 1 }])).toEqual([
    'x',
    'a',
    'b',
    'c',
  ])
  expect(nextLoaded(four, [{ id: null, grams: 1 }])).toEqual(four.loaded)
  expect(
    nextLoaded({ ...four, group: 'cama_grande' }, [{ id: 'x', grams: 1 }]),
  ).toEqual(['x'])
})

it('uso medido', () => {
  const at = (d: number, h: number) => new Date(2026, 11, d, h).toISOString()
  const past = (patch = {}) => ({
    group: 'multicolor' as const,
    startedAt: at(18, 10),
    expectedEnd: at(20, 10),
    endedAt: at(21, 10),
    ...patch,
  })
  // 48 h en 10 días con 2 máquinas; cerrarlo tarde no suma.
  expect(measuredUse([past()], 'multicolor', 2, morning)).toEqual({
    share: 0.1,
    days: 10,
  })
  expect(
    measuredUse([past({ startedAt: at(27, 10) })], 'multicolor', 2, morning),
  ).toBeNull()
  expect(measuredUse([], 'multicolor', 2, morning)).toBeNull()
})
