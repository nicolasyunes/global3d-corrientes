import { supabase } from '@/lib/supabase'
import type { Database } from '@/lib/database.types'
import { groupOf, type WorkshopConfig } from '@/features/capacity/capacity'
import {
  getWorkshopConfig,
  listWorkLoad,
  type WorkLoad,
} from '@/features/capacity/capacity.api'
import { plateFilaments, type PlateDraft } from '@/features/capacity/plates'
import { toPlate, type PlateRow } from '@/features/capacity/plates.api'
import { USAGE_DAYS, type StockProduct } from './recommend'

type Tables = Database['public']['Tables']
export type PrintJobRow = Tables['print_jobs']['Row']

export type LiveRow = Tables['printer_status']['Row']

export interface Printer {
  id: string
  name: string
  model: string
  group: ReturnType<typeof groupOf>
  active: boolean
  loaded: string[]
}

export interface MachinesData extends WorkLoad {
  cfg: WorkshopConfig
  printers: Printer[]
  // Running ones and those of the last weeks.
  jobs: PrintJobRow[]
  plates: Map<string, PlateDraft[]>
  products: StockProduct[]
}

const DAY = 86_400_000
const SALES_DAYS = 60
const since = (days: number) => new Date(Date.now() - days * DAY).toISOString()

function check<T>(res: {
  data: T | null
  error: { message: string } | null
}): T {
  if (res.error) throw new Error(res.error.message)
  return res.data as T
}

export const jobFilaments = (job: Pick<PrintJobRow, 'filaments'>) =>
  plateFilaments(job.filaments).map((f) => ({
    id: f.filament_color_id,
    grams: f.grams,
  }))

// What sells and ran out, best sellers first, with how long it took the last
// time it was printed for stock.
export function stockProducts(
  products: readonly { id: string; name: string }[],
  sales: readonly { product_id: string | null; quantity: number }[],
  printed: readonly PrintJobRow[],
  printers: readonly Printer[],
): StockProduct[] {
  const sold = new Map<string, number>()
  for (const s of sales)
    if (s.product_id)
      sold.set(s.product_id, (sold.get(s.product_id) ?? 0) + s.quantity)
  return products
    .filter((p) => sold.has(p.id))
    .map((p) => {
      // `printed` comes newest first.
      const job = printed.find((j) => j.product_id === p.id)
      return {
        id: p.id,
        name: p.name,
        sold: sold.get(p.id)!,
        last: job
          ? {
              hours: job.print_seconds / 3600,
              quantity: job.quantity,
              group:
                printers.find((m) => m.id === job.printer_id)?.group ??
                'multicolor',
            }
          : null,
      }
    })
    .sort((a, b) => b.sold - a.sold || a.name.localeCompare(b.name, 'es'))
}

export async function loadMachines(): Promise<MachinesData> {
  const [cfg, work, printers, recent, plates, products, sales, printed] =
    await Promise.all([
      getWorkshopConfig(),
      listWorkLoad(),
      supabase.from('printers').select('*').order('position'),
      supabase
        .from('print_jobs')
        .select('*')
        .or(`ended_at.is.null,started_at.gte.${since(USAGE_DAYS * 2)}`)
        .order('started_at', { ascending: false }),
      supabase
        .from('order_plates')
        .select('*, orders!inner(status)')
        .not(
          'orders.status',
          'in',
          '(post_processing,finished,delivered,cancelled)',
        )
        .order('position'),
      supabase
        .from('products')
        .select('id, name')
        .eq('active', true)
        .eq('stock_quantity', 0),
      supabase
        .from('sale_items')
        .select('product_id, quantity, sales!inner(sold_at, voided_at)')
        .not('product_id', 'is', null)
        .is('sales.voided_at', null)
        .gte('sales.sold_at', since(SALES_DAYS)),
      supabase
        .from('print_jobs')
        .select('*')
        .eq('result', 'ok')
        .not('product_id', 'is', null)
        .order('started_at', { ascending: false }),
    ])
  const machines = check(printers).map((p): Printer => ({
    id: p.id,
    name: p.name,
    model: p.model,
    group: groupOf(p.machine_group),
    active: p.active,
    loaded: Array.isArray(p.loaded) ? (p.loaded as string[]) : [],
  }))
  const byOrder = new Map<string, PlateDraft[]>()
  for (const row of check(plates) as unknown as PlateRow[])
    byOrder.set(row.order_id, [
      ...(byOrder.get(row.order_id) ?? []),
      toPlate(row),
    ])
  return {
    cfg,
    ...work,
    printers: machines,
    jobs: check(recent),
    plates: byOrder,
    products: stockProducts(
      check(products),
      check(sales),
      check(printed),
      machines,
    ),
  }
}

// Live state sent by the workshop agent. Optional: without it, or before the
// migration is applied, the page works as before.
export async function loadLive(): Promise<Map<string, LiveRow>> {
  const { data } = await supabase.from('printer_status').select('*')
  return new Map((data ?? []).map((r) => [r.printer_id, r]))
}

export interface StartJob {
  printerId: string
  plateId?: string | null
  orderId?: string | null
  productId?: string | null
  label?: string | null
  hours?: number
  quantity?: number
}

export async function startJob(
  job: StartJob,
  operatorId: string | null,
): Promise<void> {
  const { error } = await supabase.rpc('start_print_job', {
    p_printer: job.printerId,
    p_operator: operatorId,
    p_plate: job.plateId ?? null,
    p_order: job.orderId ?? null,
    p_product: job.productId ?? null,
    p_label: job.label ?? null,
    p_seconds: job.hours ? Math.max(1, Math.round(job.hours * 3600)) : null,
    p_quantity: job.quantity ?? 1,
  })
  if (error) throw new Error(error.message)
}

export type JobResult = 'ok' | 'failed' | 'cancelled'

export async function finishJob(
  jobId: string,
  result: JobResult,
  operatorId: string | null,
): Promise<void> {
  const { error } = await supabase.rpc('finish_print_job', {
    p_job: jobId,
    p_result: result,
    p_operator: operatorId,
  })
  if (error) throw new Error(error.message)
}

export async function updatePrinter(
  id: string,
  fields: { loaded?: string[]; active?: boolean },
): Promise<void> {
  const { error } = await supabase.from('printers').update(fields).eq('id', id)
  if (error) throw new Error(error.message)
}
