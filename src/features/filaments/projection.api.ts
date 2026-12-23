import { supabase } from '@/lib/supabase'
import type { PendingPiece } from './projection'

// Once an order reaches post-processing its printing is over, even if some
// piece was never ticked.
const PRINTED = '(post_processing,finished,delivered,cancelled)'

interface PieceRaw {
  id: string
  label: string
  color: string | null
  filament_color_id: string | null
  quantity_total: number
  quantity_done: number
  grams?: number | string | null
  order_id: string
  orders: {
    due_date: string
    urgent: boolean | null
    waiting_reason: string | null
    customers: { name: string } | null
  } | null
  order_items: { description: string } | null
}

// Every unfinished piece of an open order. Web orders still to be confirmed
// are hidden by the database. Selecting * keeps this working before the
// grams column exists.
export async function listPendingPieces(): Promise<PendingPiece[]> {
  const { data, error } = await supabase
    .from('order_production_tasks')
    .select(
      '*, orders!inner(due_date, status, urgent, waiting_reason, customers(name)), order_items(description)',
    )
    .neq('status', 'done')
    .not('orders.status', 'in', PRINTED)
  if (error) throw new Error(error.message)
  return ((data ?? []) as unknown as PieceRaw[])
    .filter((row) => row.orders)
    .map((row) => ({
      id: row.id,
      label: row.label,
      color: row.color,
      filamentColorId: row.filament_color_id,
      units: Math.max(0, row.quantity_total - row.quantity_done),
      grams: row.grams == null ? null : Number(row.grams),
      orderId: row.order_id,
      customer: row.orders!.customers?.name ?? 'Sin nombre',
      item: row.order_items?.description ?? '',
      due: row.orders!.due_date,
      urgent: row.orders!.urgent ?? false,
      waiting: row.orders!.waiting_reason != null,
    }))
}

export interface UncountedOrder {
  id: string
  title: string
  customer: string
  due: string
}

interface OrderRaw {
  id: string
  title: string | null
  due_date: string
  waiting_reason: string | null
  customers: { name: string } | null
  order_production_tasks: { id: string }[]
}

// Open, confirmed orders with no pieces: the projection can't see them.
export async function listOrdersWithoutPieces(): Promise<UncountedOrder[]> {
  const { data, error } = await supabase
    .from('orders')
    .select(
      'id, title, due_date, waiting_reason, customers(name), order_production_tasks(id)',
    )
    .not('status', 'in', PRINTED)
    .order('due_date', { ascending: true })
  if (error) throw new Error(error.message)
  return ((data ?? []) as unknown as OrderRaw[])
    .filter(
      (o) => !o.waiting_reason && (o.order_production_tasks ?? []).length === 0,
    )
    .map((o) => ({
      id: o.id,
      title: o.title ?? 'Pedido',
      customer: o.customers?.name ?? 'Sin nombre',
      due: o.due_date,
    }))
}

function explain(error: { code?: string; message: string }): never {
  // PostgREST: the function or column isn't there yet.
  if (error.code === 'PGRST202' || error.code === 'PGRST204')
    throw new Error(
      'Falta aplicar la migración de proyección de filamento en la base.',
    )
  throw new Error(error.message)
}

// Weight per unit: saved for that product and part, and applied to every
// equal piece still to print.
export async function setPieceGrams(
  taskId: string,
  grams: number | null,
  operatorId: string | null,
): Promise<number> {
  const { data, error } = await supabase.rpc('set_piece_grams', {
    p_task: taskId,
    p_grams: grams,
    p_operator: operatorId,
  })
  if (error) explain(error)
  return data as number
}

export async function setOpenFilament(
  colorId: string,
  grams: number,
  operatorId: string | null,
): Promise<void> {
  const { error } = await supabase.rpc('set_open_filament', {
    p_color: colorId,
    p_grams: grams,
    p_operator: operatorId,
  })
  if (error) explain(error)
}

// Ties pieces written as free text ("gris") to one filament of the catalog.
export async function assignFilament(
  taskIds: readonly string[],
  colorId: string,
  colorName: string,
  operatorId: string | null,
): Promise<void> {
  const { error } = await supabase
    .from('order_production_tasks')
    .update({
      filament_color_id: colorId,
      color: colorName,
      updated_by: operatorId,
    })
    .in('id', taskIds as string[])
  if (error) explain(error)
}
