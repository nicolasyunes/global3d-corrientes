import {
  closingTime,
  dayName,
  groupOf,
  isStaffed,
  nextStaffed,
  orderHours,
  pendingFraction,
  printBy,
  startBy,
  type MachineGroup,
  type Progress,
  type WorkshopConfig,
} from '@/features/capacity/capacity'
import type { QueueOrder } from '@/features/capacity/capacity.api'
import type { PlateDraft } from '@/features/capacity/plates'
import { toISODate } from '@/features/orders/validation'

// "¿Qué pongo ahora?". Pure: receives the moment, the work and the machines.

export interface JobFilament {
  id: string | null
  grams: number
}

export interface Job {
  key: string
  kind: 'plate' | 'order' | 'stock'
  orderId: string | null
  plateId: string | null
  productId: string | null
  label: string
  detail: string
  hours: number
  // Hours by size, not from a sliced file.
  estimated: boolean
  // null = any machine
  group: MachineGroup | null
  // Last day to start it; null = no date.
  start: string | null
  urgent: boolean
  flexible: boolean
  // How many machines could print it at once.
  copies: number
  quantity: number
  filaments: JobFilament[]
  thumbnailPath: string | null
}

export interface Machine {
  id: string
  group: MachineGroup
  loaded: string[]
}

export interface Running {
  orderId: string | null
  plateId: string | null
  productId: string | null
  filaments: JobFilament[]
}

export type Mode = 'now' | 'night'

export interface Context {
  now: Date
  mode: Mode
  cfg: WorkshopConfig
  // Grams in the workshop per catalog color.
  stock: ReadonlyMap<string, number>
}

export interface Option {
  job: Job
  end: Date
  // Hours the machine would wait for someone to take the piece out.
  idle: number
  changes: number
  reasons: string[]
}

export interface StockProduct {
  id: string
  name: string
  sold: number
  // Last time it was printed for stock.
  last: { hours: number; quantity: number; group: MachineGroup } | null
}

const HOUR = 3_600_000
// From this length on, a job is better left for the night.
export const LONG_JOB = 8
const NIGHT_MARGIN = 3

export function buildJobs(
  orders: readonly QueueOrder[],
  progress: Readonly<Record<string, Progress>>,
  plates: ReadonlyMap<string, readonly PlateDraft[]>,
  products: readonly StockProduct[],
  running: readonly Running[],
  cfg: WorkshopConfig,
): Job[] {
  const jobs: Job[] = []
  for (const o of orders) {
    if (o.waiting_reason?.trim()) continue
    const left = orderHours(o, cfg) * pendingFraction(progress[o.id])
    if (left <= 0) continue
    const base = {
      orderId: o.id,
      productId: null,
      label: o.title ?? 'Pedido',
      group: groupOf(o.machine_group),
      start: startBy(printBy(o), left),
      urgent: o.urgent,
      flexible: o.flexible,
      quantity: 1,
    }
    const own = plates.get(o.id) ?? []
    for (const p of own) {
      const copies =
        p.copies -
        p.doneCopies -
        running.filter((r) => r.plateId === p.id).length
      if (copies <= 0) continue
      jobs.push({
        ...base,
        key: p.id,
        kind: 'plate',
        plateId: p.id,
        detail: `${o.customer} · placa ${p.plateIndex}`,
        hours: p.seconds / 3600,
        estimated: false,
        copies,
        filaments: p.filaments.map((f) => ({
          id: f.filament_color_id,
          grams: f.grams,
        })),
        thumbnailPath: p.thumbnailPath,
      })
    }
    // Without a file the whole order is one job, unless it is already going.
    if (
      own.length === 0 &&
      o.waitingPieces &&
      !running.some((r) => r.orderId === o.id)
    )
      jobs.push({
        ...base,
        key: o.id,
        kind: 'order',
        plateId: null,
        detail: o.customer,
        hours: left,
        estimated: o.print_hours == null,
        copies: 1,
        filaments: [],
        thumbnailPath: null,
      })
  }
  for (const p of products) {
    if (!p.last || running.some((r) => r.productId === p.id)) continue
    jobs.push({
      key: p.id,
      kind: 'stock',
      orderId: null,
      plateId: null,
      productId: p.id,
      label: p.name,
      detail: 'Para el local',
      hours: p.last.hours,
      estimated: false,
      group: p.last.group,
      start: null,
      urgent: false,
      flexible: true,
      copies: 1,
      quantity: p.last.quantity,
      filaments: [],
      thumbnailPath: null,
    })
  }
  return jobs
}

// Close to closing time, what goes in now stays for the night.
export function autoMode(now: Date, cfg: WorkshopConfig): Mode {
  const left = (closingTime(now, cfg).getTime() - now.getTime()) / HOUR
  return left <= NIGHT_MARGIN ? 'night' : 'now'
}

function tier(job: Job, today: string): number {
  if (job.kind === 'stock') return 4
  if (job.urgent) return 0
  if (job.flexible) return 3
  return job.start !== null && job.start <= today ? 1 : 2
}

const clock = (d: Date) =>
  d.toLocaleTimeString('es-AR', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })

export function whenText(d: Date, now: Date): string {
  const day = toISODate(d)
  const today = toISODate(now)
  return day === today
    ? `a las ${clock(d)}`
    : `el ${dayName(day, today)} a las ${clock(d)}`
}

function missing(job: Job, stock: ReadonlyMap<string, number>): boolean {
  const need = new Map<string, number>()
  for (const f of job.filaments)
    if (f.id) need.set(f.id, (need.get(f.id) ?? 0) + f.grams)
  return [...need].some(([id, g]) => (stock.get(id) ?? 0) < g)
}

export function fits(job: Job, machine: Machine): boolean {
  return job.group === null || job.group === machine.group
}

export function rank(
  machine: Machine,
  jobs: readonly Job[],
  { now, mode, cfg, stock }: Context,
): Option[] {
  const today = toISODate(now)
  const begin = mode === 'night' ? closingTime(now, cfg) : now
  const options = jobs
    .filter((j) => fits(j, machine) && !missing(j, stock))
    .map((job) => {
      const end = new Date(begin.getTime() + job.hours * HOUR)
      const back = nextStaffed(end, cfg)
      const idle = (back.getTime() - end.getTime()) / HOUR
      const ids = new Set(job.filaments.map((f) => f.id).filter((id) => id))
      const changes = [...ids].filter(
        (id) => !machine.loaded.includes(id!),
      ).length
      const level = tier(job, today)
      // Long and not in a hurry: keep the day for short ones.
      const forNight =
        mode === 'now' &&
        isStaffed(now, cfg) &&
        level >= 2 &&
        job.hours >= LONG_JOB
      const reasons = [
        level === 0
          ? 'Urgente'
          : level === 1
            ? 'Hay que empezarlo hoy'
            : level === 2
              ? `Empezar hasta el ${dayName(job.start!, today)}`
              : level === 3
                ? 'Sin apuro'
                : 'Sin stock en el local',
        idle > 0
          ? `Termina ${whenText(end, now)}; sin gente hasta las ${clock(back)}`
          : `Termina ${whenText(end, now)}, con gente`,
      ]
      if (ids.size > 0)
        reasons.push(
          changes === 0
            ? 'Sin cambiar colores'
            : changes === 1
              ? 'Hay que poner 1 color'
              : `Hay que poner ${changes} colores`,
        )
      if (forNight) reasons.push('Conviene dejarlo para la noche')
      if (job.estimated) reasons.push('Horas estimadas por tamaño')
      return { job, end, idle, changes, reasons, level, forNight }
    })
  options.sort(
    (a, b) =>
      a.level - b.level ||
      Number(a.forNight) - Number(b.forNight) ||
      Math.round(a.idle * 2) - Math.round(b.idle * 2) ||
      a.changes - b.changes ||
      (a.job.start ?? '9999').localeCompare(b.job.start ?? '9999') ||
      // At night the longest one leaves the machine still for less.
      (mode === 'night'
        ? b.job.hours - a.job.hours
        : a.job.hours - b.job.hours) ||
      a.job.key.localeCompare(b.job.key),
  )
  return options.map(({ job, end, idle, changes, reasons }) => ({
    job,
    end,
    idle,
    changes,
    reasons,
  }))
}

export const OPTIONS_SHOWN = 3

// One plan for all the free machines: what goes first in one is not offered
// first in another, and its filament is set aside.
export function planMachines(
  machines: readonly Machine[],
  jobs: readonly Job[],
  ctx: Context,
): Map<string, Option[]> {
  const left = new Map(jobs.map((j) => [j.key, j.copies]))
  const stock = new Map(ctx.stock)
  const out = new Map<string, Option[]>()
  for (const m of machines) {
    const options = rank(
      m,
      jobs.filter((j) => (left.get(j.key) ?? 0) > 0),
      { ...ctx, stock },
    )
    out.set(m.id, options.slice(0, OPTIONS_SHOWN))
    const first = options[0]?.job
    if (!first) continue
    left.set(first.key, left.get(first.key)! - 1)
    for (const f of first.filaments)
      if (f.id) stock.set(f.id, (stock.get(f.id) ?? 0) - f.grams)
  }
  return out
}

// Jobs no machine can take because the chosen filament isn't there.
export function withoutFilament(
  jobs: readonly Job[],
  stock: ReadonlyMap<string, number>,
): Job[] {
  return jobs.filter((j) => missing(j, stock))
}

// What stays in the machine after a job: its colors first, then what was
// there, up to what fits.
export function nextLoaded(
  machine: Machine,
  filaments: readonly JobFilament[],
): string[] {
  const used = filaments.map((f) => f.id).filter((id): id is string => !!id)
  if (used.length === 0) return machine.loaded
  return [...new Set([...used, ...machine.loaded])].slice(
    0,
    Math.max(new Set(used).size, machine.group === 'multicolor' ? 4 : 1),
  )
}

export interface PastJob {
  group: MachineGroup
  startedAt: string
  expectedEnd: string
  endedAt: string | null
}

export const USAGE_DAYS = 14

// Share of the day the machines really printed, from the recorded jobs.
export function measuredUse(
  jobs: readonly PastJob[],
  group: MachineGroup,
  machines: number,
  now: Date,
): { share: number; days: number } | null {
  const own = jobs.filter((j) => j.group === group)
  if (own.length === 0 || machines === 0) return null
  const limit = now.getTime() - USAGE_DAYS * 24 * HOUR
  const first = Math.max(
    limit,
    Math.min(...own.map((j) => new Date(j.startedAt).getTime())),
  )
  const days = (now.getTime() - first) / (24 * HOUR)
  if (days < 3) return null
  let printed = 0
  for (const j of own) {
    // Someone may close it long after it ended.
    const end = Math.min(
      new Date(j.endedAt ?? now).getTime(),
      new Date(j.expectedEnd).getTime(),
      now.getTime(),
    )
    printed += Math.max(
      0,
      end - Math.max(first, new Date(j.startedAt).getTime()),
    )
  }
  return {
    share: printed / HOUR / (machines * days * 24),
    days: Math.round(days),
  }
}
