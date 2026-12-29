import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { listSales } from '@/features/sales/sales.api'
import type { ChannelFee, ChannelSale } from './channels'
import type { Range } from './stats'

// Costo y comisión viven en columnas que todavía no están en database.types.ts
// (se consultan sin tipar hasta correr `npm run gen:types`).
const db = supabase as unknown as SupabaseClient

export interface ChannelsData {
  sales: ChannelSale[]
  costs: Map<string, number | null>
  mlFee: ChannelFee | null
}

export async function loadChannelsData(range: Range): Promise<ChannelsData> {
  const sold = await listSales(range.from, range.to)
  const sales: ChannelSale[] = sold.map((s) => ({
    channel: s.channel,
    voided_at: s.voided_at,
    amount: Number(s.amount),
    sale_items: s.sale_items.map((i) => ({
      product_id: i.product_id,
      description: i.description,
      quantity: Number(i.quantity),
      unit_price: Number(i.unit_price),
    })),
  }))

  const ids = [
    ...new Set(
      sales.flatMap((s) =>
        s.sale_items.map((i) => i.product_id).filter((x): x is string => !!x),
      ),
    ),
  ]
  const costs = new Map<string, number | null>()
  // En tandas: la lista de ids va en la URL.
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await db
      .from('products')
      .select('id, unit_cost')
      .in('id', ids.slice(i, i + 100))
    if (error) throw new Error(error.message)
    for (const r of (data ?? []) as { id: string; unit_cost: number | null }[])
      costs.set(r.id, r.unit_cost == null ? null : Number(r.unit_cost))
  }

  const { data: rule, error } = await db
    .from('price_rules')
    .select('fee_pct, fee_fixed')
    .eq('channel', 'ml')
    .maybeSingle()
  if (error) throw new Error(error.message)
  const mlFee = rule
    ? {
        fee_pct: Number((rule as ChannelFee).fee_pct ?? 0),
        fee_fixed: Number((rule as ChannelFee).fee_fixed ?? 0),
      }
    : null
  return { sales, costs, mlFee }
}
