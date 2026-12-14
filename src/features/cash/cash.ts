// Caja: tipos y cálculos puros. La plata sale de cash_entries (base),
// las salidas de cash_movements y los cortes de cash_counts.

export type CashSource = 'order_payment' | 'sale' | 'filament'
export type MovementKind = 'expense' | 'withdrawal' | 'refund'

export interface CashEntry {
  at: string
  source: CashSource
  ref_id: string
  order_id: string | null
  label: string
  method: string | null
  amount: number
  operator_id: string | null
}

export interface CashMovement {
  id: string
  at: string
  kind: MovementKind
  amount: number
  reason: string
  order_id: string | null
  sale_id: string | null
  operator_id: string | null
  voided_at: string | null
  void_reason: string | null
}

export interface CashCount {
  id: string
  at: string
  counted: number
  expected: number
  difference: number
  note: string | null
  operator_id: string | null
  voided_at: string | null
  void_reason: string | null
  // Lo esperado para ese momento, recalculado hoy.
  expected_now: number
}

export interface CashExpected {
  expected: number
  base: number
  since: string | null
  cash_in: number
  cash_out: number
}

export const MOVEMENT_KIND_LABELS: Record<MovementKind, string> = {
  expense: 'Gasto',
  withdrawal: 'Retiro',
  refund: 'Devolución',
}

export const METHOD_BUCKETS = [
  { key: 'cash', label: 'Efectivo' },
  { key: 'transfer', label: 'Transferencia' },
  { key: 'mercadopago', label: 'Mercado Pago' },
  { key: 'uala', label: 'Ualá' },
  { key: 'brubank', label: 'Brubank' },
  { key: 'other', label: 'Otros' },
] as const

export type MethodBucket = (typeof METHOD_BUCKETS)[number]['key']

export function bucketOf(method: string | null): MethodBucket {
  return METHOD_BUCKETS.some((b) => b.key === method)
    ? (method as MethodBucket)
    : 'other'
}

export function methodTotals(entries: readonly CashEntry[]) {
  const sums = new Map<MethodBucket, number>()
  for (const e of entries) {
    const k = bucketOf(e.method)
    sums.set(k, (sums.get(k) ?? 0) + e.amount)
  }
  return METHOD_BUCKETS.map((b) => ({
    key: b.key,
    label: b.label,
    amount: sums.get(b.key) ?? 0,
  }))
}

export function cashOutTotal(ms: readonly CashMovement[]): number {
  return ms.reduce((s, m) => (m.voided_at ? s : s + m.amount), 0)
}

export type TimelineRow =
  | { type: 'entry'; key: string; at: string; entry: CashEntry }
  | { type: 'movement'; key: string; at: string; movement: CashMovement }
  | { type: 'count'; key: string; at: string; count: CashCount }

// A igual hora, el corte va primero: incluye lo que pasó en ese instante.
const RANK: Record<TimelineRow['type'], number> = {
  count: 0,
  movement: 1,
  entry: 2,
}

export function timeline(
  entries: readonly CashEntry[],
  movements: readonly CashMovement[],
  counts: readonly CashCount[],
  showVoided: boolean,
): TimelineRow[] {
  const rows: TimelineRow[] = [
    ...entries.map((e) => ({
      type: 'entry' as const,
      key: `e-${e.source}-${e.ref_id}`,
      at: e.at,
      entry: e,
    })),
    ...movements
      .filter((m) => showVoided || !m.voided_at)
      .map((m) => ({
        type: 'movement' as const,
        key: `m-${m.id}`,
        at: m.at,
        movement: m,
      })),
    ...counts
      .filter((c) => showVoided || !c.voided_at)
      .map((c) => ({
        type: 'count' as const,
        key: `c-${c.id}`,
        at: c.at,
        count: c,
      })),
  ]
  return rows.sort(
    (a, b) =>
      new Date(b.at).getTime() - new Date(a.at).getTime() ||
      RANK[a.type] - RANK[b.type],
  )
}

export function differenceTone(diff: number): 'ok' | 'short' | 'over' {
  if (Math.abs(diff) < 0.5) return 'ok'
  return diff < 0 ? 'short' : 'over'
}

export function countChanged(c: CashCount): boolean {
  return !c.voided_at && Math.abs(c.expected_now - c.expected) >= 0.5
}

export function entryHref(e: CashEntry): string | null {
  return e.order_id ? `/admin/orders/${e.order_id}` : null
}
