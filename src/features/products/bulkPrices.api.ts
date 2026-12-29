import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import type { BulkMode } from './bulkPrice'

// price_changes y sus funciones todavía no están en database.types.ts
// (falta `npm run gen:types`): se consultan sin tipar.
const db = supabase as unknown as SupabaseClient

function fail(error: { message: string }): never {
  throw new Error(error.message)
}

export interface PriceChange {
  id: string
  created_at: string
  operator_id: string | null
  note: string | null
  mode: BulkMode
  value: number
  round_to: number
  item_count: number
  reverted_at: string | null
}

export interface ChangeItem {
  product_id: string
  old_price: number
  new_price: number
}

export async function applyPriceChange(args: {
  operatorId: string
  mode: BulkMode
  value: number
  roundTo: number
  note: string
  items: ChangeItem[]
}): Promise<{ id: string; changed: number; skipped: number }> {
  const { data, error } = await db.rpc('apply_price_change', {
    p_operator: args.operatorId,
    p_mode: args.mode,
    p_value: args.value,
    p_round: args.roundTo,
    p_note: args.note,
    p_items: args.items,
  })
  if (error) fail(error)
  return data as { id: string; changed: number; skipped: number }
}

export async function revertPriceChange(
  operatorId: string,
  changeId: string,
): Promise<{ reverted: number; skipped: number }> {
  const { data, error } = await db.rpc('revert_price_change', {
    p_operator: operatorId,
    p_change: changeId,
  })
  if (error) fail(error)
  return data as { reverted: number; skipped: number }
}

export async function listPriceChanges(): Promise<PriceChange[]> {
  const { data, error } = await db
    .from('price_changes')
    .select(
      'id, created_at, operator_id, note, mode, value, round_to, item_count, reverted_at',
    )
    .order('created_at', { ascending: false })
    .limit(10)
  if (error) fail(error)
  return ((data ?? []) as PriceChange[]).map((c) => ({
    ...c,
    value: Number(c.value),
  }))
}
