import { supabase } from '@/lib/supabase'
import { listCashEntries } from '@/features/cash/cash.api'
import { deliveredMoments } from './stats.api'
import { pageAll } from './paging'
import type { Range } from './stats'
import type { SummaryOrder, SummaryPayment } from './summary'

export interface SummaryData {
  orders: SummaryOrder[]
  payments: SummaryPayment[]
  deliveredAt: Map<string, string>
}

type OrderRow = Omit<SummaryOrder, 'quantity'> & {
  order_items: { quantity: number }[] | null
}

// PostgREST caps a response at 1000 rows: every list is read page by page with
// a stable order.
async function allOrders(): Promise<SummaryOrder[]> {
  const rows = await pageAll<OrderRow>(
    (from, to) =>
      supabase
        .from('orders')
        .select(
          'id, customer_id, created_at, due_date, status, total_amount, pending_balance, flexible, origin_channel, order_items(quantity)',
        )
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to) as unknown as PromiseLike<{
        data: OrderRow[] | null
        error: { message: string } | null
      }>,
  )
  return rows.map(({ order_items, ...o }) => ({
    ...o,
    quantity: (order_items ?? []).reduce((s, i) => s + (i.quantity ?? 0), 0),
  }))
}

// Orders are read whole (tens a month; "Por cobrar" and "clientes nuevos" need
// the history). Payments and sales only from the oldest day any card needs.
export async function loadSummary(range: Range, cmp: Range | null): Promise<SummaryData> {
  const since = cmp && cmp.from.getTime() < range.from.getTime() ? cmp.from : range.from

  // Cobros de pedidos, ventas sin pedido (mostrador y Mercado Libre) y filamento,
  // de la misma fuente que la Caja.
  const [orders, entries, deliveredAt] = await Promise.all([
    allOrders(),
    listCashEntries(since, range.to),
    deliveredMoments(),
  ])

  const SOURCE = { order_payment: 'order', sale: 'direct', filament: 'filament' } as const
  const payments: SummaryPayment[] = entries.map((e) => ({
    id: e.ref_id,
    amount: e.amount,
    method: e.method,
    at: e.at,
    source: SOURCE[e.source],
  }))
  return { orders, payments, deliveredAt }
}
