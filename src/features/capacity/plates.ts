import { baseMaterial, type FilamentLine } from '@/features/filaments/filaments'
import type { MachineGroup } from './capacity'
import { machineGroupOf, type SlicedPlate } from './slicedFile'

export interface PlateFilament {
  type: string
  color: string
  // Per copy.
  grams: number
  filament_color_id: string | null
}

// As the database keeps it (jsonb).
export function plateFilaments(value: unknown): PlateFilament[] {
  if (!Array.isArray(value)) return []
  return (value as Partial<PlateFilament>[]).map((f) => ({
    type: f?.type ?? 'PLA',
    color: f?.color ?? '#808080',
    grams: Number(f?.grams ?? 0),
    filament_color_id: f?.filament_color_id ?? null,
  }))
}

export interface PlateDraft {
  // Local key; `saved` says whether it already is a row.
  id: string
  saved: boolean
  fileName: string
  plateIndex: number
  copies: number
  doneCopies: number
  seconds: number
  grams: number
  printerModel: string | null
  filaments: PlateFilament[]
  thumbnail: Blob | null
  thumbnailPath: string | null
}

export function draftPlates(
  fileName: string,
  plates: readonly SlicedPlate[],
): PlateDraft[] {
  return plates.map((p) => ({
    id: crypto.randomUUID(),
    saved: false,
    fileName,
    plateIndex: p.index,
    copies: 1,
    doneCopies: 0,
    seconds: p.seconds,
    grams: p.grams,
    printerModel: p.printerModel,
    filaments: p.filaments.map((f) => ({ ...f, filament_color_id: null })),
    thumbnail: p.thumbnail,
    thumbnailPath: null,
  }))
}

// Hours of every copy, as they go in the order (one decimal).
export function platesHours(plates: readonly PlateDraft[]): number | null {
  const seconds = plates.reduce((n, p) => n + p.seconds * p.copies, 0)
  return seconds > 0 ? Math.max(0.1, Math.round(seconds / 360) / 10) : null
}

export const hoursField = (hours: number | null) =>
  hours == null ? '' : String(hours).replace('.', ',')

// The hours follow the file until someone types their own.
export function nextHours(
  current: string,
  before: readonly PlateDraft[],
  after: readonly PlateDraft[],
): string {
  const auto =
    current.trim() === '' || current === hoursField(platesHours(before))
  return auto ? hoursField(platesHours(after)) : current
}

export function platesGroup(
  plates: readonly PlateDraft[],
): MachineGroup | null {
  const groups = plates.map((p) => machineGroupOf(p.printerModel))
  // One plate for a big bed sends the order there.
  if (groups.includes('cama_grande')) return 'cama_grande'
  return groups.find((g) => g != null) ?? null
}

export interface PlateColor {
  key: string
  type: string
  color: string
  grams: number
  // Still to print.
  pendingGrams: number
  filamentId: string | null
}

export const colorKey = (f: Pick<PlateFilament, 'type' | 'color'>) =>
  `${f.type}|${f.color}`

// One row per color of the file, all plates and copies together.
export function plateColors(plates: readonly PlateDraft[]): PlateColor[] {
  const out = new Map<string, PlateColor>()
  for (const p of plates)
    for (const f of p.filaments) {
      const key = colorKey(f)
      const row = out.get(key) ?? {
        key,
        type: f.type,
        color: f.color,
        grams: 0,
        pendingGrams: 0,
        filamentId: f.filament_color_id,
      }
      row.grams += f.grams * p.copies
      row.pendingGrams += f.grams * Math.max(0, p.copies - p.doneCopies)
      out.set(key, row)
    }
  return [...out.values()].sort((a, b) => b.grams - a.grams)
}

export function assignColor(
  plates: readonly PlateDraft[],
  key: string,
  filamentId: string | null,
): PlateDraft[] {
  return plates.map((p) => ({
    ...p,
    filaments: p.filaments.map((f) =>
      colorKey(f) === key ? { ...f, filament_color_id: filamentId } : f,
    ),
  }))
}

function rgb(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(hex)
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : null
}

// The catalog filament that looks most like a file color, same material;
// with equal looks, the one with more stock.
export function closestFilament(
  lines: readonly FilamentLine[],
  { type, color }: Pick<PlateFilament, 'type' | 'color'>,
): { id: string; name: string; line: string; swatch: string } | null {
  const target = rgb(color)
  if (!target) return null
  const wanted = type.toUpperCase().split(/[\s-]/)[0]
  let best: {
    d: number
    stock: number
    id: string
    name: string
    line: string
    swatch: string
  } | null = null
  for (const line of lines) {
    if (baseMaterial(line.material).toUpperCase() !== wanted) continue
    for (const c of line.colors) {
      const own = rgb(c.swatch)
      if (!own) continue
      const d = own.reduce((n, v, i) => n + (v - target[i]) ** 2, 0)
      const stock = c.stock + (c.stock_refill ?? 0)
      if (!best || d < best.d || (d === best.d && stock > best.stock))
        best = {
          d,
          stock,
          id: c.id,
          name: c.name,
          line: `${line.brand} ${line.name}`,
          swatch: c.swatch,
        }
    }
  }
  return (
    best && {
      id: best.id,
      name: best.name,
      line: best.line,
      swatch: best.swatch,
    }
  )
}
