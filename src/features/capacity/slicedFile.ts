import type { MachineGroup } from './capacity'

// Reads what the slicer already worked out (hours, grams, colors) from a 3MF
// or a G-code, in the browser. The file itself is never uploaded.

export interface SlicedFilament {
  type: string
  // "#RRGGBB"
  color: string
  grams: number
}

export interface SlicedPlate {
  index: number
  seconds: number
  grams: number
  printerModel: string | null
  filaments: SlicedFilament[]
  thumbnail: Blob | null
}

export const UNSLICED =
  'Este archivo no está laminado. Laminalo, guardalo de nuevo y volvé a soltarlo.'
export const UNREADABLE = 'No se pudo leer este archivo.'

export class SlicedFileError extends Error {}

export const SLICED_ACCEPT = '.3mf,.gcode,.gco'

export function isSlicedFile(name: string): boolean {
  return /\.(3mf|gcode|gco)$/i.test(name)
}

// Printer model → machine group; null when it isn't one of ours.
export function machineGroupOf(model: string | null): MachineGroup | null {
  if (!model) return null
  if (/neptune|orange ?storm/i.test(model)) return 'cama_grande'
  // Bambu writes internal ids (C12 = P1S, N2S = A1) in the 3MF.
  if (/bambu|snapmaker|^(BL-P\d+|C1\d|N\d\w?|O1\w)$/i.test(model.trim()))
    return 'multicolor'
  return null
}

const num = (v: string | undefined) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

function hex(color: string | undefined): string {
  const m = /^#?([0-9a-f]{6})/i.exec(color?.trim() ?? '')
  return m ? `#${m[1].toLowerCase()}` : '#808080'
}

// ---------------------------------------------------------------------------
// ZIP: only the central directory and the few entries we need.
// ---------------------------------------------------------------------------
interface ZipEntry {
  method: number
  size: number
  offset: number
}

const MAX32 = 0xffffffff

const view = async (blob: Blob) => new DataView(await blob.arrayBuffer())

async function zipEntries(file: Blob): Promise<Map<string, ZipEntry>> {
  const tailStart = Math.max(0, file.size - 65_557)
  const tail = await view(file.slice(tailStart))
  let end = tail.byteLength - 22
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) throw new SlicedFileError(UNREADABLE)
  let size = tail.getUint32(end + 12, true)
  let start = tail.getUint32(end + 16, true)
  // ZIP64: Bambu Studio writes it even for small files.
  if (start === MAX32 || size === MAX32) {
    if (end < 20 || tail.getUint32(end - 20, true) !== 0x07064b50)
      throw new SlicedFileError(UNREADABLE)
    const at = Number(tail.getBigUint64(end - 12, true))
    const end64 = await view(file.slice(at, at + 56))
    size = Number(end64.getBigUint64(40, true))
    start = Number(end64.getBigUint64(48, true))
  }
  const dir = await view(file.slice(start, start + size))
  const names = new TextDecoder()
  const out = new Map<string, ZipEntry>()
  let p = 0
  while (p + 46 <= dir.byteLength && dir.getUint32(p, true) === 0x02014b50) {
    const nameLen = dir.getUint16(p + 28, true)
    const name = names.decode(new Uint8Array(dir.buffer, p + 46, nameLen))
    const extraLen = dir.getUint16(p + 30, true)
    let size = dir.getUint32(p + 20, true)
    let offset = dir.getUint32(p + 42, true)
    if (size === MAX32 || offset === MAX32) {
      // The real values, in this order, only for the fields that overflow.
      let e = p + 46 + nameLen
      const stop = e + extraLen
      while (e + 4 <= stop && dir.getUint16(e, true) !== 1)
        e += 4 + dir.getUint16(e + 2, true)
      let field = e + 4
      if (dir.getUint32(p + 24, true) === MAX32) field += 8
      if (size === MAX32) {
        size = Number(dir.getBigUint64(field, true))
        field += 8
      }
      if (offset === MAX32) offset = Number(dir.getBigUint64(field, true))
    }
    out.set(name.replace(/\\/g, '/'), {
      method: dir.getUint16(p + 10, true),
      size,
      offset,
    })
    p += 46 + nameLen + extraLen + dir.getUint16(p + 32, true)
  }
  if (out.size === 0) throw new SlicedFileError(UNREADABLE)
  return out
}

async function zipRead(file: Blob, entry: ZipEntry): Promise<ArrayBuffer> {
  const head = await view(file.slice(entry.offset, entry.offset + 30))
  if (head.byteLength < 30 || head.getUint32(0, true) !== 0x04034b50)
    throw new SlicedFileError(UNREADABLE)
  const start =
    entry.offset + 30 + head.getUint16(26, true) + head.getUint16(28, true)
  const raw = file.slice(start, start + entry.size)
  if (entry.method === 0) return raw.arrayBuffer()
  if (entry.method !== 8) throw new SlicedFileError(UNREADABLE)
  return new Response(
    raw.stream().pipeThrough(new DecompressionStream('deflate-raw')),
  ).arrayBuffer()
}

function attributes(tag: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [, key, value] of tag.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g))
    out[key] = value
  return out
}

export function parseSliceInfo(xml: string): SlicedPlate[] {
  const plates: SlicedPlate[] = []
  for (const [, body] of xml.matchAll(/<plate>([\s\S]*?)<\/plate>/g)) {
    const meta: Record<string, string> = {}
    for (const [tag] of body.matchAll(/<metadata\b[^>]*>/g)) {
      const a = attributes(tag)
      if (a.key) meta[a.key] = a.value ?? ''
    }
    const seconds = Math.round(num(meta.prediction))
    if (seconds <= 0) continue
    const filaments = [...body.matchAll(/<filament\b[^>]*>/g)].map(([tag]) => {
      const a = attributes(tag)
      return {
        type: a.type || 'PLA',
        color: hex(a.color),
        grams: num(a.used_g),
      }
    })
    plates.push({
      index: Math.max(1, Math.round(num(meta.index)) || plates.length + 1),
      seconds,
      grams: num(meta.weight) || filaments.reduce((n, f) => n + f.grams, 0),
      printerModel: meta.printer_model_id || null,
      filaments: filaments.filter((f) => f.grams > 0),
      thumbnail: null,
    })
  }
  return plates
}

async function read3mf(file: Blob): Promise<SlicedPlate[]> {
  const entries = await zipEntries(file)
  const info = entries.get('Metadata/slice_info.config')
  if (!info) throw new SlicedFileError(UNSLICED)
  const plates = parseSliceInfo(
    new TextDecoder().decode(await zipRead(file, info)),
  )
  if (plates.length === 0) throw new SlicedFileError(UNSLICED)
  for (const plate of plates) {
    const image = entries.get(`Metadata/plate_${plate.index}.png`)
    if (!image) continue
    try {
      plate.thumbnail = new Blob([await zipRead(file, image)], {
        type: 'image/png',
      })
    } catch {
      // The photo is a nicety: the numbers still count.
    }
  }
  return plates
}

// ---------------------------------------------------------------------------
// G-code: the summary is in the first and last lines.
// ---------------------------------------------------------------------------
// "1d 2h 34m 6s" → seconds
export function parseDuration(text: string): number {
  const unit: Record<string, number> = { d: 86400, h: 3600, m: 60, s: 1 }
  let total = 0
  for (const [, n, u] of text.matchAll(/(\d+)\s*([dhms])/g))
    total += Number(n) * unit[u]
  return total
}

export function parseGcode(text: string): SlicedPlate {
  const field = (name: string) =>
    new RegExp(`^;\\s*${name}\\s*[=:]\\s*(.+)$`, 'mi').exec(text)?.[1].trim()
  const time =
    field('estimated printing time \\(normal mode\\)') ??
    /total estimated time:\s*([^;\r\n]+)/i.exec(text)?.[1]
  const seconds = time ? parseDuration(time) : num(field('TIME'))
  if (seconds <= 0) throw new SlicedFileError(UNREADABLE)
  const list = (value: string | undefined, sep: RegExp) =>
    (value ?? '').split(sep).map((s) => s.trim())
  const used = list(
    field('filament used \\[g\\]') ?? field('total filament weight \\[g\\]'),
    /,/,
  ).map(num)
  const types = list(field('filament_type'), /[;,]/)
  const colors = list(field('filament_colou?r'), /[;,]/)
  const filaments = used
    .map((grams, i) => ({
      type: types[i] || types[0] || 'PLA',
      color: hex(colors[i]),
      grams,
    }))
    .filter((f) => f.grams > 0)
  return {
    index: 1,
    seconds: Math.round(seconds),
    grams: filaments.reduce((n, f) => n + f.grams, 0),
    printerModel: field('printer_model') ?? null,
    filaments,
    thumbnail: null,
  }
}

const HEAD = 128 * 1024
const TAIL = 512 * 1024

export async function readSlicedFile(file: File): Promise<SlicedPlate[]> {
  try {
    if (/\.3mf$/i.test(file.name)) return await read3mf(file)
    if (!isSlicedFile(file.name)) throw new SlicedFileError(UNREADABLE)
    const text =
      file.size <= HEAD + TAIL
        ? await file.text()
        : `${await file.slice(0, HEAD).text()}\n${await file.slice(file.size - TAIL).text()}`
    return [parseGcode(text)]
  } catch (err) {
    if (err instanceof SlicedFileError) throw err
    throw new SlicedFileError(UNREADABLE)
  }
}
