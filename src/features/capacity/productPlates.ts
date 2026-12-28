import type { PlateDraft } from './plates'

// A plate of a catalog product; `units` is what one print of it yields.
export type ProductPlate = PlateDraft & { units: number }

export interface PlannedItem {
  product: string
  productId?: string | null
  quantity: number
}

// Plates for an order, only when every item has its own: a partial list would
// leave the rest of the order out of Máquinas.
export function plannedPlates(
  items: readonly PlannedItem[],
  byProduct: ReadonlyMap<string, readonly ProductPlate[]>,
): PlateDraft[] {
  const out: PlateDraft[] = []
  for (const item of items) {
    const own = item.productId ? byProduct.get(item.productId) : undefined
    if (!own?.length) return []
    for (const { units, ...plate } of own)
      out.push({
        ...plate,
        id: crypto.randomUUID(),
        saved: false,
        copies: Math.ceil(item.quantity / units),
        doneCopies: 0,
      })
  }
  return out
}
