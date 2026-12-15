import { supabase } from '@/lib/supabase'
import { pageAll } from '@/features/stats/paging'
import {
  ACCOUNT_METHODS,
  type AccountMethod,
  type CashCount,
  type CashEntry,
  type CashExpected,
  type CashMovement,
  type MovementKind,
  type OpenOrder,
} from './cash'

// Los errores de la base vienen en castellano, listos para la pantalla.
function fail(error: { message: string }): never {
  throw new Error(error.message)
}

const num = (v: unknown) => Number(v ?? 0)

type Raw = Record<string, unknown>

function toMovement(r: Raw): CashMovement {
  return {
    ...(r as unknown as CashMovement),
    amount: num(r.amount),
    method: (r.method as AccountMethod | undefined) ?? 'cash',
    to_method: (r.to_method as AccountMethod | null | undefined) ?? null,
  }
}

function toCount(r: Raw): CashCount {
  const expected = num(r.expected)
  return {
    ...(r as unknown as CashCount),
    method: (r.method as AccountMethod | undefined) ?? 'cash',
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

export async function getCashExpected(
  method: AccountMethod = 'cash',
): Promise<CashExpected> {
  const { data, error } = await supabase.rpc('cash_expected', {
    p_method: method,
  })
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

export async function getAllExpected(): Promise<
  Record<AccountMethod, CashExpected>
> {
  const rows = await Promise.all(ACCOUNT_METHODS.map((m) => getCashExpected(m)))
  return Object.fromEntries(
    ACCOUNT_METHODS.map((m, i) => [m, rows[i]]),
  ) as Record<AccountMethod, CashExpected>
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

// Último corte no anulado de cada cuenta, sin importar el período mostrado.
export async function listLastCounts(): Promise<
  Record<AccountMethod, CashCount | null>
> {
  const rows = await Promise.all(
    ACCOUNT_METHODS.map(async (m) => {
      const { data, error } = await supabase
        .from('cash_counts')
        .select('*')
        .eq('method', m)
        .is('voided_at', null)
        .order('at', { ascending: false })
        .limit(1)
      if (error) fail(error)
      const r = ((data ?? []) as Raw[])[0]
      return r ? toCount(r) : null
    }),
  )
  return Object.fromEntries(
    ACCOUNT_METHODS.map((m, i) => [m, rows[i]]),
  ) as Record<AccountMethod, CashCount | null>
}

// Pedidos con saldo pendiente o con algo cobrado y sin entregar.
export async function listOpenOrders(): Promise<OpenOrder[]> {
  const { data, error } = await supabase.rpc('cash_open_orders', {})
  if (error) fail(error)
  return ((data as Raw[] | null) ?? []).map((r) => ({
    orderId: r.order_id as string,
    title: r.title as string,
    status: r.status as string,
    paid: num(r.paid),
    pendingBalance: num(r.pending_balance),
  }))
}

export async function registerCashMovement(
  input: {
    kind: MovementKind
    amount: number
    reason: string
    orderId?: string | null
    saleId?: string | null
    method?: AccountMethod
    toMethod?: AccountMethod | null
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
    p_method: input.method ?? 'cash',
    p_to_method: input.toMethod ?? null,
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
  method: AccountMethod = 'cash',
): Promise<CashCount> {
  const { data, error } = await supabase.rpc('register_cash_count', {
    p_counted: counted,
    p_operator: operatorId as string,
    p_note: note.trim() || null,
    p_method: method,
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
