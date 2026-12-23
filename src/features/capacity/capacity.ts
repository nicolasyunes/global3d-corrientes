import { addDaysISO } from '@/features/orders/list'
import { toISODate } from '@/features/orders/validation'

// Plazos y cupos: cuántas horas de máquina hay comprometidas y qué fecha se
// puede prometer. Todo puro: "ahora" y la configuración entran por parámetro.

export const PRINT_SIZES = ['chico', 'mediano', 'grande', 'muy_grande'] as const
export type PrintSize = (typeof PRINT_SIZES)[number]
export const SIZE_LABEL: Record<PrintSize, string> = {
  chico: 'Chico',
  mediano: 'Mediano',
  grande: 'Grande',
  muy_grande: 'Muy grande',
}

export const MACHINE_GROUPS = ['multicolor', 'cama_grande'] as const
export type MachineGroup = (typeof MACHINE_GROUPS)[number]
export const GROUP_LABEL: Record<MachineGroup, string> = {
  multicolor: 'Multicolor',
  cama_grande: 'Cama grande',
}

export interface WorkshopConfig {
  // Share of the day a machine really prints, and how full a date may get
  // before we stop suggesting it (0–1).
  use: number
  target: number
  hours: Record<PrintSize, number>
  machines: Record<MachineGroup, number>
  // Staffed hours ("HH:MM") and days (0 = domingo).
  openFrom: string
  openTo: string
  openDays: number[]
}

// Same values the database starts with; for screens that can do without the
// real ones.
export const DEFAULT_CONFIG: WorkshopConfig = {
  use: 0.55,
  target: 0.85,
  hours: { chico: 3, mediano: 8, grande: 20, muy_grande: 45 },
  machines: { multicolor: 6, cama_grande: 3 },
  openFrom: '09:00',
  openTo: '21:00',
  openDays: [1, 2, 3, 4, 5, 6],
}

export interface LoadOrder {
  id: string
  status: string
  due_date: string
  waiting_reason: string | null
  flexible: boolean
  pp_sand: boolean
  pp_paint: boolean
  print_size: string | null
  print_hours: number | null
  machine_group: string
}

export interface Progress {
  done: number
  total: number
}

export interface Commitment {
  id: string
  group: MachineGroup
  // Last day it can be printing.
  by: string
  hours: number
}

const PRINTED = ['post_processing', 'finished', 'delivered', 'cancelled']
export const HORIZON_DAYS = 90
const DAY_MS = 86_400_000
const HOUR_MS = 3_600_000

export function groupOf(value: string | null | undefined): MachineGroup {
  return value === 'cama_grande' ? 'cama_grande' : 'multicolor'
}

export function orderHours(
  o: Pick<LoadOrder, 'print_size' | 'print_hours'>,
  cfg: WorkshopConfig,
): number {
  if (o.print_hours != null) return Number(o.print_hours)
  return (
    cfg.hours[(o.print_size as PrintSize) ?? 'mediano'] ?? cfg.hours.mediano
  )
}

export function pendingFraction(progress: Progress | undefined): number {
  if (!progress || progress.total <= 0) return 1
  return Math.min(1, Math.max(0, 1 - progress.done / progress.total))
}

export function pendingHours(
  o: LoadOrder,
  progress: Progress | undefined,
  cfg: WorkshopConfig,
): number {
  if (PRINTED.includes(o.status)) return 0
  return orderHours(o, cfg) * pendingFraction(progress)
}

// "Impreso para el": the day before the delivery, two if it is sanded or
// painted.
export function printBy(
  o: Pick<LoadOrder, 'due_date' | 'pp_sand' | 'pp_paint'>,
): string {
  return addDaysISO(o.due_date, o.pp_sand || o.pp_paint ? -2 : -1)
}

// "Empezar antes del": counts the last printing day.
export function startBy(by: string, hours: number): string {
  return addDaysISO(by, 1 - Math.max(1, Math.ceil(hours / 24)))
}

export function commitments(
  orders: readonly LoadOrder[],
  progress: Readonly<Record<string, Progress>>,
  now: Date,
  cfg: WorkshopConfig,
  excludeId?: string | null,
): Commitment[] {
  const today = toISODate(now)
  const out: Commitment[] = []
  for (const o of orders) {
    if (o.id === excludeId || o.flexible || o.waiting_reason?.trim()) continue
    const hours = pendingHours(o, progress[o.id], cfg)
    if (hours <= 0) continue
    const by = printBy(o)
    // Late work still takes a machine: it counts from today.
    out.push({
      id: o.id,
      group: groupOf(o.machine_group),
      by: by < today ? today : by,
      hours,
    })
  }
  return out
}

// Hours from now to the end of that day.
export function hoursUntilEnd(iso: string, now: Date): number {
  const [y, m, d] = iso.split('-').map(Number)
  const end = new Date(y, m - 1, d + 1).getTime()
  return Math.max(0, (end - now.getTime()) / HOUR_MS)
}

export function capacityUntil(
  iso: string,
  group: MachineGroup,
  now: Date,
  cfg: WorkshopConfig,
): number {
  return cfg.machines[group] * cfg.use * hoursUntilEnd(iso, now)
}

// 0.8 = 80% of what the machines can print until that day.
export function occupancy(
  iso: string,
  group: MachineGroup,
  work: readonly Commitment[],
  now: Date,
  cfg: WorkshopConfig,
  extra = 0,
): number {
  const load =
    extra +
    work
      .filter((c) => c.group === group && c.by <= iso)
      .reduce((n, c) => n + c.hours, 0)
  if (load <= 0) return 0
  const capacity = capacityUntil(iso, group, now, cfg)
  return capacity > 0 ? load / capacity : Infinity
}

export interface DateRequest {
  due: string
  hours: number
  group: MachineGroup
  post: boolean
}

export type DateCheck = 'ok' | 'time' | 'full'

// Whether the order fits that delivery without making anyone else late.
export function checkDate(
  { due, hours, group, post }: DateRequest,
  work: readonly Commitment[],
  now: Date,
  cfg: WorkshopConfig,
): DateCheck {
  const by = printBy({ due_date: due, pp_sand: post, pp_paint: false })
  // One order goes in one machine.
  if (by < toISODate(now) || hoursUntilEnd(by, now) < hours) return 'time'
  const days = new Set([by])
  for (const c of work) if (c.group === group && c.by > by) days.add(c.by)
  for (const day of days)
    if (occupancy(day, group, work, now, cfg, hours) > cfg.target + 1e-9)
      return 'full'
  return 'ok'
}

function weekday(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

// First delivery that fits, Monday to Saturday.
export function suggestDate(
  request: Omit<DateRequest, 'due'>,
  work: readonly Commitment[],
  now: Date,
  cfg: WorkshopConfig,
): string | null {
  const today = toISODate(now)
  for (let i = 0; i <= HORIZON_DAYS; i++) {
    const due = addDaysISO(today, i)
    if (weekday(due) === 0) continue
    if (checkDate({ ...request, due }, work, now, cfg) === 'ok') return due
  }
  return null
}

// "lunes 4", or "lunes 4/1" when it is not this month.
export function dayName(iso: string, today: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  const name = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('es-AR', {
    weekday: 'long',
    timeZone: 'UTC',
  })
  return iso.slice(0, 7) === today.slice(0, 7)
    ? `${name} ${d}`
    : `${name} ${d}/${m}`
}

const H = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 })
// 0.5 → "30 min", 20.6 → "20,6 h".
export function hoursText(hours: number): string {
  const min = Math.round(hours * 60)
  if (min < 60) return `${Math.max(1, min)} min`
  return `${H.format(hours)} h`
}

export function parseHours(text: string): number | null {
  const n = Number(text.trim().replace(',', '.'))
  if (!text.trim() || !Number.isFinite(n) || n <= 0 || n >= 100000) return null
  return Math.max(0.1, Math.round(n * 10) / 10)
}

// ---------------------------------------------------------------------------
// Staffed hours
// ---------------------------------------------------------------------------
const minutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + (m || 0)
}

function at(base: Date, dayOffset: number, hhmm: string): Date {
  const total = minutes(hhmm)
  return new Date(
    base.getFullYear(),
    base.getMonth(),
    base.getDate() + dayOffset,
    Math.floor(total / 60),
    total % 60,
  )
}

export function isStaffed(when: Date, cfg: WorkshopConfig): boolean {
  if (!cfg.openDays.includes(when.getDay())) return false
  return when >= at(when, 0, cfg.openFrom) && when < at(when, 0, cfg.openTo)
}

// The next moment with someone in the workshop (itself when already open).
export function nextStaffed(when: Date, cfg: WorkshopConfig): Date {
  if (isStaffed(when, cfg)) return when
  for (let i = 0; i <= 7; i++) {
    const open = at(when, i, cfg.openFrom)
    if (open >= when && cfg.openDays.includes(open.getDay())) return open
  }
  return new Date(when.getTime() + 7 * DAY_MS)
}

// When today's shift ends; the same moment when it is closed.
export function closingTime(now: Date, cfg: WorkshopConfig): Date {
  return isStaffed(now, cfg) ? at(now, 0, cfg.openTo) : now
}
