// Ventas por canal (local, WhatsApp, Instagram, web, MercadoLibre…): cuánto se
// vendió, el ticket promedio, lo más vendido y cuánto queda después del costo.
// Pura: sin base ni pantalla. El margen es una estimación y solo cuenta las
// líneas cuyo producto tiene el costo cargado.
import {
  ORIGIN_CHANNEL_LABELS,
  type OriginChannel,
} from '@/lib/domain-constants'

export interface ChannelSaleItem {
  product_id: string | null
  description: string
  quantity: number
  unit_price: number
}

export interface ChannelSale {
  channel: string | null
  voided_at: string | null
  amount: number
  sale_items: ChannelSaleItem[]
}

// Comisión de MercadoLibre (estimada): % sobre lo cobrado + cargo fijo por unidad.
export interface ChannelFee {
  fee_pct: number
  fee_fixed: number
}

export interface ChannelRow {
  key: string
  label: string
  count: number
  amount: number
  units: number
  avgTicket: number
  /** Lo que queda después de costo y comisión, solo de lo que tiene costo. */
  margin: number | null
  /** % de lo facturado que tiene costo cargado (0–100). */
  coverage: number
}

export interface TopProduct {
  description: string
  units: number
  amount: number
}

export interface ChannelReport {
  rows: ChannelRow[]
  top: Record<string, TopProduct[]>
  total: { count: number; amount: number }
}

const NONE = 'none'

export function channelLabel(key: string): string {
  return key === NONE
    ? 'Sin canal'
    : (ORIGIN_CHANNEL_LABELS[key as OriginChannel] ?? key)
}

export function channelReport(
  sales: readonly ChannelSale[],
  costs: ReadonlyMap<string, number | null>,
  mlFee?: ChannelFee | null,
  topN = 5,
): ChannelReport {
  const acc = new Map<
    string,
    {
      count: number
      amount: number
      units: number
      costed: number
      cost: number
      fees: number
      prods: Map<string, TopProduct>
    }
  >()
  let totalCount = 0
  let totalAmount = 0

  for (const s of sales) {
    if (s.voided_at) continue
    const key = s.channel ?? NONE
    const c = acc.get(key) ?? {
      count: 0,
      amount: 0,
      units: 0,
      costed: 0,
      cost: 0,
      fees: 0,
      prods: new Map(),
    }
    c.count += 1
    c.amount += Number(s.amount)
    totalCount += 1
    totalAmount += Number(s.amount)
    for (const it of s.sale_items) {
      const qty = Number(it.quantity)
      const line = Number(it.unit_price) * qty
      c.units += qty
      const pk = it.product_id ?? `d:${it.description.trim().toLowerCase()}`
      const p = c.prods.get(pk) ?? {
        description: it.description,
        units: 0,
        amount: 0,
      }
      p.units += qty
      p.amount += line
      c.prods.set(pk, p)
      const unitCost = it.product_id ? costs.get(it.product_id) : null
      if (unitCost != null) {
        c.costed += line
        c.cost += unitCost * qty
        if (key === 'mercadolibre' && mlFee)
          c.fees += line * (mlFee.fee_pct / 100) + mlFee.fee_fixed * qty
      }
    }
    acc.set(key, c)
  }

  const rows: ChannelRow[] = [...acc.entries()]
    .map(([key, c]) => ({
      key,
      label: channelLabel(key),
      count: c.count,
      amount: c.amount,
      units: c.units,
      avgTicket: c.count ? c.amount / c.count : 0,
      margin: c.costed > 0 ? c.costed - c.cost - c.fees : null,
      coverage: c.amount > 0 ? Math.min(100, (c.costed / c.amount) * 100) : 0,
    }))
    .sort((a, b) => b.amount - a.amount)

  const top: Record<string, TopProduct[]> = {}
  for (const [key, c] of acc)
    top[key] = [...c.prods.values()]
      .sort((a, b) => b.units - a.units || b.amount - a.amount)
      .slice(0, topN)

  return { rows, top, total: { count: totalCount, amount: totalAmount } }
}
