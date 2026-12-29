// Etiquetas para el local: nombre, precio y un QR a la página del producto en
// la tienda. Parte pura: tamaños, links y cuántas se imprimen.

export const STORE_URL = 'https://www.global3d.com.ar'

export interface LabelSize {
  id: string
  label: string
  width: number // mm
  height: number // mm
}

export const LABEL_SIZES: LabelSize[] = [
  { id: '40x25', label: '40 × 25 mm (chica)', width: 40, height: 25 },
  { id: '50x30', label: '50 × 30 mm', width: 50, height: 30 },
  { id: '60x40', label: '60 × 40 mm (grande)', width: 60, height: 40 },
]

export type LabelLayout = 'hoja' | 'rollo'

export const LAYOUT_LABELS: Record<LabelLayout, string> = {
  hoja: 'Hoja A4 (varias por hoja)',
  rollo: 'Rollo de etiquetas (una por etiqueta)',
}

// El QR lleva a la ficha del producto (la tienda usa el slug de la familia).
export function productUrl(slug: string): string {
  return `${STORE_URL}/p/${slug}`
}

export interface LabelProduct {
  productId: string
  name: string
  slug: string
  price: number // precio en el local
}

export interface LabelPick {
  product: LabelProduct
  copies: number
}

export const MAX_COPIES = 99

export function clampCopies(n: number): number {
  if (!Number.isFinite(n)) return 1
  return Math.min(MAX_COPIES, Math.max(1, Math.round(n)))
}

// Una entrada por etiqueta que sale de la impresora.
export function expandLabels(picks: readonly LabelPick[]): LabelProduct[] {
  return picks.flatMap((p) =>
    Array.from({ length: clampCopies(p.copies) }, () => p.product),
  )
}

// El @page del navegador: rollo = una etiqueta por página; hoja = A4.
export function pageCss(layout: LabelLayout, size: LabelSize): string {
  return layout === 'rollo'
    ? `@page { size: ${size.width}mm ${size.height}mm; margin: 0; }`
    : '@page { size: A4; margin: 8mm; }'
}
