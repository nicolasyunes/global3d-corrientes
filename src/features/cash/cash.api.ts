import { supabase } from '@/lib/supabase'
import { pageAll } from '@/features/stats/paging'
import type {
  CashCount,
  CashEntry,
  CashExpected,
  CashMovement,
  MovementKind,
} from './cash'

// Los errores de la base vienen en castellano, listos para la pantalla.
function fail(error: { message: string }): never {
  throw new Error(error.message)
}

const num = (v: unknown) => Number(v ?? 0)

type Raw = Record<string, unknown>

function toMovement(r: Raw): CashMovement {
  return { ...(r as unknown as CashMovement), amount: num(r.amount) }
}

function toCount(r: Raw): CashCount {
  const expected = num(r.expected)
  return {
    ...(r as unknown as CashCount),
    counted: num(r.counted),
    expected,
    difference: num(r.difference),
    expected_now: r.expected_now == null ? expected : num(r.expected_now),
  }
}

// PostgREST corta en 1000 filas: se lee por páginas con orden estable.
export async function listCashEntries(
  from: Date,
  to: Date,
): Promise<CashEntry[]> {
  const args = { p_from: from.toISOString(), p_to: to.toISOString() }
  const rows = await pageAll<Raw>(
    (a, b) =>
      supabase
        .rpc('cash_entries', args)
        .order('at', { ascending: true })
        .order('ref_id', { ascending: true })
        .range(a, b) as unknown as PromiseLike<{
        data: Raw[] | null
        error: { message: string } | null
      }>,
  )
  return rows.map((r) => ({
    ...(r as unknown as CashEntry),
    amount: num(r.amount),
  }))
}

export async function getCashExpected(): Promise<CashExpected> {
  const { data, error } = await supabase.rpc('cash_expected', {})
  if (error) fail(error)
  const r = ((data as Raw[] | null) ?? [])[0] ?? {}
  return {
    expected: num(r.expected),
    base: num(r.base),
    since: (r.since as string | null) ?? null,
    cash_in: num(r.cash_in),
    cash_out: num(r.cash_out),
  }
}

export async function listCashMovements(
  from: Date,
  to: Date,
): Promise<CashMovement[]> {
  const { data, error } = await supabase
    .from('cash_movements')
    .select('*')
    .gte('at', from.toISOString())
    .lt('at', to.toISOString())
    .order('at', { ascending: false })
  if (error) fail(error)
  return ((data ?? []) as Raw[]).map(toMovement)
}

export async function listCashCounts(
  from: Date,
  to: Date,
): Promise<CashCount[]> {
  const { data, error } = await supabase.rpc('cash_counts_between', {
    p_from: from.toISOString(),
    p_to: to.toISOString(),
  })
  if (error) fail(error)
  return ((data as Raw[] | null) ?? []).map(toCount)
}

export interface UnpaidDelivery {
  orderId: string
  title: string
  balance: number
  at: string
}

// Pedidos entregados en el período que siguen con saldo: ¿se cobró sin cargarlo?
export async function listUnpaidDeliveries(
  from: Date,
  to: Date,
): Promise<UnpaidDelivery[]> {
  const { data, error } = await supabase
    .from('sales')
    .select('sold_at, order_id, orders(id, title, pending_balance)')
    .not('order_id', 'is', null)
    .is('voided_at', null)
    .gte('sold_at', from.toISOString())
    .lt('sold_at', to.toISOString())
    .order('sold_at', { ascending: false })
  if (error) fail(error)
  type Row = {
    sold_at: string
    order_id: string
    orders: {
      id: string
      title: string | null
      pending_balance: number | null
    } | null
  }
  return ((data ?? []) as unknown as Row[])
    .filter((r) => num(r.orders?.pending_balance) > 0)
    .map((r) => ({
      orderId: r.order_id,
      title: r.orders?.title?.trim() || 'Pedido',
      balance: num(r.orders?.pending_balance),
      at: r.sold_at,
    }))
}

export async function registerCashMovement(
  input: {
    kind: MovementKind
    amount: number
    reason: string
    orderId?: string | null
    saleId?: string | null
  },
  operatorId: string | null,
): Promise<CashMovement> {
  const { data, error } = await supabase.rpc('register_cash_movement', {
    p_kind: input.kind,
    p_amount: input.amount,
    p_reason: input.reason,
    p_operator: operatorId as string,
    p_order: input.orderId ?? null,
    p_sale: input.saleId ?? null,
  } as never)
  if (error) fail(error)
  return toMovement(data as unknown as Raw)
}

export async function voidCashMovement(
  id: string,
  operatorId: string | null,
  reason: string,
): Promise<void> {
  const { error } = await supabase.rpc('void_cash_movement', {
    p_id: id,
    p_operator: operatorId as string,
    p_reason: reason,
  })
  if (error) fail(error)
}

export async function registerCashCount(
  counted: number,
  operatorId: string | null,
  note: string,
): Promise<CashCount> {
  const { data, error } = await supabase.rpc('register_cash_count', {
    p_counted: counted,
    p_operator: operatorId as string,
    p_note: note.trim() || null,
  } as never)
  if (error) fail(error)
  return toCount(data as unknown as Raw)
}

export async function voidCashCount(
  id: string,
  operatorId: string | null,
  reason: string,
): Promise<void> {
  const { error } = await supabase.rpc('void_cash_count', {
    p_id: id,
    p_operator: operatorId as string,
    p_reason: reason,
  })
  if (error) fail(error)
}
