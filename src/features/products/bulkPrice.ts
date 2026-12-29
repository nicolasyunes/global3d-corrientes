// Cambio de precios en lote: cuenta pura (sin base ni pantalla).
export type BulkMode = 'pct' | 'fijo'

export const ROUNDINGS = [1, 10, 50, 100, 500, 1000] as const

// "10", "-5", "7,5" → número. Vacío o basura → null.
export function parseSigned(raw: string): number | null {
  const text = raw.trim().replace(',', '.')
  if (text === '' || !/^[+-]?\d+(\.\d+)?$/.test(text)) return null
  return Number(text)
}

// Precio nuevo: +x % o +$x (negativo baja), redondeado al múltiplo más cercano.
export function newPrice(
  old: number,
  mode: BulkMode,
  value: number,
  roundTo: number,
): number {
  const raw = mode === 'pct' ? old * (1 + value / 100) : old + value
  const step = Math.max(1, roundTo)
  return Math.max(0, Math.round(raw / step) * step)
}

export interface BulkProduct {
  id: string
  name: string
  base_price: number | null
  active: boolean
}

export interface BulkRow {
  id: string
  name: string
  active: boolean
  old: number
  next: number
  /** El precio cambia y es mayor que 0. */
  valid: boolean
}

// Solo los que tienen precio: sin precio no hay nada que ajustar.
export function previewRows(
  products: readonly BulkProduct[],
  mode: BulkMode,
  value: number | null,
  roundTo: number,
): BulkRow[] {
  return products
    .filter((p) => p.base_price != null && Number(p.base_price) > 0)
    .map((p) => {
      const old = Number(p.base_price)
      const next = value == null ? old : newPrice(old, mode, value, roundTo)
      return {
        id: p.id,
        name: p.name,
        active: p.active,
        old,
        next,
        valid: next > 0 && next !== old,
      }
    })
}

export function describeChange(mode: BulkMode, value: number): string {
  const sign = value >= 0 ? '+' : '−'
  const n = Math.abs(value).toLocaleString('es-AR')
  return mode === 'pct' ? `${sign}${n} %` : `${sign}$${n}`
}
