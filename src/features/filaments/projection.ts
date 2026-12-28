import { colorSwatch, isToPaint } from '@/features/production/pieces'
import {
  baseMaterial,
  colorTotal,
  type FilamentColor,
  type FilamentLine,
} from './filaments'

// Gramos de una bobina entera (todo el stock se cuenta en bobinas de 1 kg).
export const SPOOL_GRAMS = 1000

// A piece of an open order that still has units to print.
export interface PendingPiece {
  id: string
  label: string
  color: string | null
  filamentColorId: string | null
  // Units still to print.
  units: number
  // Per unit; null = never weighed.
  grams: number | null
  orderId: string
  customer: string
  // The order item it belongs to ("Vaso Spiderman"); '' for loose pieces.
  item: string
  due: string
  urgent: boolean
  // "En espera": not confirmed yet.
  waiting: boolean
  // Comes from a sliced file: `units` are copies of the plate, `grams` what
  // this color takes in each one.
  plate?: { type: string; color: string }
  // Part of the order is still to be sliced.
  partial?: boolean
}

export interface ProjectionOptions {
  // Extra filament for failed prints, purges and supports.
  marginPct: number
  includeWaiting: boolean
  // Only deliveries up to this day; late ones always count.
  until?: string | null
}

export interface StockEntry {
  colorId: string
  line: string
  name: string
  swatch: string
  spools: number
  openGrams: number
  checkedAt: string | null
}

// The same part of the same product, which shares one weight.
export interface WeightGroup {
  key: string
  taskId: string
  item: string
  label: string
  units: number
  // null when unknown or when the pieces disagree.
  grams: number | null
  missing: boolean
}

export type DemandStatus = 'buy' | 'unknown' | 'tight' | 'ok' | 'other'

export interface Demand {
  key: string
  name: string
  material: string
  swatch: string | null
  kind: 'color' | 'paint' | 'none' | 'unassigned'
  inCatalog: boolean
  units: number
  unknownUnits: number
  // Known grams, margin included.
  needGrams: number
  spools: number
  openGrams: number
  availableGrams: number
  toBuy: number
  // Due date of the first piece the stock doesn't reach.
  runsOut: string | null
  status: DemandStatus
  stock: StockEntry[]
  // Catalog colors whose name starts with this one, when there's no exact match.
  similar: StockEntry[]
  pieces: PendingPiece[]
  weights: WeightGroup[]
}

export interface Projection {
  demands: Demand[]
  needGrams: number
  units: number
  unknownUnits: number
  spoolsToBuy: number
  colorsToBuy: number
  // Units left out because their order is "En espera".
  waitingUnits: number
}

// Same rules as g3d_fold / g3d_color_name in the database.
export function fold(text: string | null | undefined): string {
  return (text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function colorName(text: string | null | undefined): string {
  return fold(text).replace(
    /\b(roj|negr|blanc|amarill|dorad|platead|morad)a\b/g,
    '$1o',
  )
}

// Free text is typed any way ("gris"); it reads as a color name.
const capitalize = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1)

const SPECIAL_FINISHES = [
  'Silk',
  'Fluo',
  'Clear',
  'Wood',
  'Traslúcido',
  'Multicolor',
]

// A silk or fluo red is not "red": it only matches free text when its name
// already says so ("Amarillo Fluo").
function finishTag(color: Pick<FilamentColor, 'name' | 'finish'>): string {
  if (!SPECIAL_FINISHES.includes(color.finish)) return ''
  return fold(color.name).includes(fold(color.finish)) ? '' : color.finish
}

function keyOf(material: string, name: string, tag: string): string {
  return `${material}|${colorName(name)}|${tag}`
}

interface Indexed {
  key: string
  material: string
  name: string
  entry: StockEntry
}

function indexStock(lines: readonly FilamentLine[]): Map<string, Indexed> {
  const out = new Map<string, Indexed>()
  for (const line of lines) {
    const material = baseMaterial(line.material)
    for (const c of line.colors) {
      const tag = finishTag(c)
      out.set(c.id, {
        key: keyOf(material, c.name, tag),
        material,
        name: tag ? `${c.name} ${tag}` : c.name,
        entry: {
          colorId: c.id,
          line: `${line.brand} ${line.name}`,
          name: c.name,
          swatch: c.swatch,
          spools: colorTotal(c),
          openGrams: Math.max(0, c.open_grams ?? 0),
          checkedAt: c.open_checked_at ?? null,
        },
      })
    }
  }
  return out
}

const byPriority = (a: PendingPiece, b: PendingPiece) =>
  Number(b.urgent) - Number(a.urgent) || a.due.localeCompare(b.due)

export function gramsWithMargin(
  units: number,
  grams: number,
  marginPct: number,
): number {
  // Rounded to 0.1 g so float noise never asks for an extra spool.
  return Math.round((units * grams * (100 + marginPct)) / 10) / 10
}

function weightGroups(pieces: readonly PendingPiece[]): WeightGroup[] {
  const groups = new Map<string, WeightGroup>()
  for (const p of pieces) {
    // A sliced file already knows its grams: nothing to type.
    if (p.plate) continue
    const key = `${fold(p.item)}|${fold(p.label)}`
    const g = groups.get(key)
    if (!g) {
      groups.set(key, {
        key,
        taskId: p.id,
        item: p.item,
        label: p.label,
        units: p.units,
        grams: p.grams,
        missing: p.grams == null,
      })
      continue
    }
    g.units += p.units
    if (p.grams == null) {
      g.missing = true
      g.taskId = p.id
    }
    if (g.grams !== p.grams) g.grams = null
  }
  return [...groups.values()].sort(
    (a, b) =>
      Number(b.missing) - Number(a.missing) ||
      a.item.localeCompare(b.item, 'es') ||
      a.label.localeCompare(b.label, 'es'),
  )
}

const STATUS_ORDER: Record<DemandStatus, number> = {
  buy: 0,
  unknown: 1,
  tight: 2,
  ok: 3,
  other: 4,
}

export function project(
  lines: readonly FilamentLine[],
  pieces: readonly PendingPiece[],
  { marginPct, includeWaiting, until }: ProjectionOptions,
): Projection {
  const stock = indexStock(lines)
  const groups = new Map<
    string,
    Omit<Demand, 'status' | 'toBuy' | 'runsOut' | 'weights'>
  >()
  let waitingUnits = 0

  for (const piece of pieces) {
    if (piece.units <= 0) continue
    if (until && piece.due > until) continue
    if (piece.waiting && !includeWaiting) {
      waitingUnits += piece.units
      continue
    }
    const chosen = piece.filamentColorId
      ? stock.get(piece.filamentColorId)
      : undefined
    let key: string
    let kind: Demand['kind'] = 'color'
    if (chosen) key = chosen.key
    else if (piece.plate) [key, kind] = ['unassigned', 'unassigned']
    else if (isToPaint(piece.color)) [key, kind] = ['paint', 'paint']
    else if (!fold(piece.color)) [key, kind] = ['none', 'none']
    else key = keyOf('PLA', piece.color!, '')

    let group = groups.get(key)
    if (!group) {
      const pool =
        kind === 'color' ? [...stock.values()].filter((s) => s.key === key) : []
      const name =
        kind === 'paint'
          ? 'Para pintar'
          : kind === 'none'
            ? 'Sin color'
            : kind === 'unassigned'
              ? 'Sin asignar'
              : (chosen?.name ??
                pool[0]?.name ??
                capitalize(piece.color!.trim()))
      const entries = pool
        .map((s) => s.entry)
        .sort(
          (a, b) =>
            b.spools - a.spools ||
            b.openGrams - a.openGrams ||
            a.line.localeCompare(b.line, 'es'),
        )
      const spools = entries.reduce((n, e) => n + e.spools, 0)
      const openGrams = entries.reduce((n, e) => n + e.openGrams, 0)
      const wanted = colorName(piece.color)
      group = {
        key,
        name,
        material: chosen?.material ?? 'PLA',
        swatch: entries[0]?.swatch ?? colorSwatch(piece.color),
        kind,
        inCatalog: entries.length > 0,
        units: 0,
        unknownUnits: 0,
        needGrams: 0,
        spools,
        openGrams,
        availableGrams: spools * SPOOL_GRAMS + openGrams,
        stock: entries,
        similar:
          kind === 'color' && entries.length === 0
            ? [...stock.values()]
                .filter(
                  (s) =>
                    s.material === 'PLA' &&
                    colorName(s.entry.name).startsWith(`${wanted} `),
                )
                .map((s) => s.entry)
                .sort((a, b) => b.spools - a.spools)
            : [],
        pieces: [],
      }
      groups.set(key, group)
    }
    group.pieces.push(piece)
    group.units += piece.units
    if (piece.grams == null) group.unknownUnits += piece.units
    else group.needGrams += gramsWithMargin(piece.units, piece.grams, marginPct)
  }

  const demands = [...groups.values()].map((g): Demand => {
    g.pieces.sort(byPriority)
    const need = Math.ceil(Math.round(g.needGrams * 10) / 10)
    let toBuy = 0
    let runsOut: string | null = null
    if (g.kind === 'color') {
      const short = need - g.availableGrams
      if (short > 0) toBuy = Math.ceil(short / SPOOL_GRAMS)
      // Nothing on the shelf and something to print: at least one spool,
      // even before anyone weighs the pieces.
      if (g.availableGrams === 0 && g.unknownUnits > 0)
        toBuy = Math.max(toBuy, 1)
      if (toBuy > 0) {
        let used = 0
        for (const p of g.pieces) {
          used +=
            p.grams == null ? 0 : gramsWithMargin(p.units, p.grams, marginPct)
          if (g.availableGrams === 0 || used > g.availableGrams) {
            runsOut = p.due
            break
          }
        }
      }
    }
    const status: DemandStatus =
      g.kind !== 'color'
        ? 'other'
        : toBuy > 0
          ? 'buy'
          : g.unknownUnits > 0
            ? 'unknown'
            : g.availableGrams - need < SPOOL_GRAMS
              ? 'tight'
              : 'ok'
    return {
      ...g,
      needGrams: need,
      toBuy,
      runsOut,
      status,
      weights: weightGroups(g.pieces),
    }
  })

  demands.sort(
    (a, b) =>
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      (a.runsOut ?? '9999').localeCompare(b.runsOut ?? '9999') ||
      b.needGrams - a.needGrams ||
      a.name.localeCompare(b.name, 'es'),
  )

  return {
    demands,
    needGrams: demands.reduce((n, d) => n + d.needGrams, 0),
    units: demands.reduce((n, d) => n + d.units, 0),
    unknownUnits: demands.reduce((n, d) => n + d.unknownUnits, 0),
    spoolsToBuy: demands.reduce((n, d) => n + d.toBuy, 0),
    colorsToBuy: demands.filter((d) => d.toBuy > 0).length,
    waitingUnits,
  }
}

const KG = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 })
const G = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 })

// 850 → "850 g", 2400 → "2,4 kg".
export function grams(n: number): string {
  return n >= 1000 ? `${KG.format(n / 1000)} kg` : `${G.format(n)} g`
}

// "2026-12-24" → "24/12".
export function shortDate(iso: string): string {
  const [, m, d] = iso.split('-')
  return `${Number(d)}/${Number(m)}`
}

export interface IncompleteOrder {
  id: string
  customer: string
  due: string
  reason: 'partial' | 'unweighed'
}

// Orders whose filament the total doesn't fully know.
export function incompleteOrders(
  pieces: readonly PendingPiece[],
): IncompleteOrder[] {
  const byOrder = new Map<string, PendingPiece[]>()
  for (const p of pieces)
    if (p.units > 0 && !p.waiting)
      byOrder.set(p.orderId, [...(byOrder.get(p.orderId) ?? []), p])
  const out: IncompleteOrder[] = []
  for (const [id, list] of byOrder) {
    const reason = list.some((p) => p.partial)
      ? 'partial'
      : list.every((p) => p.grams == null)
        ? 'unweighed'
        : null
    if (reason)
      out.push({ id, customer: list[0].customer, due: list[0].due, reason })
  }
  return out.sort((a, b) => a.due.localeCompare(b.due))
}

export interface FilamentUse {
  // In the workshop minus what the other orders need.
  freeGrams: number
  // Spools to buy so this order can be printed too.
  toBuy: number
}

// What is left of a filament for an order that needs `needGrams` of it.
export function filamentUse(
  lines: readonly FilamentLine[],
  others: readonly PendingPiece[],
  colorId: string,
  needGrams: number,
  marginPct: number,
): FilamentUse {
  const probe: PendingPiece = {
    id: 'probe',
    label: '',
    color: null,
    filamentColorId: colorId,
    units: 1,
    grams: 0,
    orderId: 'probe',
    customer: '',
    item: '',
    due: '9999-12-31',
    urgent: false,
    waiting: false,
  }
  const demand = project(lines, [...others, probe], {
    marginPct,
    includeWaiting: false,
  }).demands.find((d) => d.pieces.includes(probe))
  const freeGrams = demand ? demand.availableGrams - demand.needGrams : 0
  const short =
    gramsWithMargin(1, needGrams, marginPct) - Math.max(0, freeGrams)
  return { freeGrams, toBuy: short > 0 ? Math.ceil(short / SPOOL_GRAMS) : 0 }
}

// The message to send the supplier: one line per color to buy.
export function shoppingList(p: Projection): string {
  const rows = p.demands
    .filter((d) => d.toBuy > 0)
    .map((d) => `• ${d.toBuy} × ${d.name} (${d.material}) — 1 kg`)
  if (rows.length === 0) return ''
  const total = p.spoolsToBuy === 1 ? '1 bobina' : `${p.spoolsToBuy} bobinas`
  return `Filamento a comprar (${total}):\n${rows.join('\n')}`
}
