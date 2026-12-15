// Caja: tipos y cálculos puros. La plata sale de cash_entries (base),
// las salidas de cash_movements y los cortes de cash_counts.

export type CashSource = 'order_payment' | 'sale' | 'filament'
export type EntryKind =
  | 'deposit'
  | 'balance'
  | 'full'
  | 'payment'
  | 'counter'
  | 'filament'
export type MovementKind = 'expense' | 'withdrawal' | 'refund' | 'transfer'

// Cuentas que se cuadran con un corte propio. 'other' no es una cuenta.
export const ACCOUNT_METHODS = [
  'cash',
  'transfer',
  'mercadopago',
  'uala',
  'brubank',
] as const
export type AccountMethod = (typeof ACCOUNT_METHODS)[number]

export interface CashEntry {
  at: string
  source: CashSource
  ref_id: string
  order_id: string | null
  kind: EntryKind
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
  method: AccountMethod
  to_method: AccountMethod | null
  operator_id: string | null
  voided_at: string | null
  void_reason: string | null
}

export interface CashCount {
  id: string
  at: string
  method: AccountMethod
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
  transfer: 'Pasaje entre cuentas',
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

export function accountLabel(m: string | null): string {
  return METHOD_BUCKETS.find((b) => b.key === m)?.label ?? 'Otros'
}

export function formatHour(iso: string, withDate: boolean): string {
  const d = new Date(iso)
  const t = d.toLocaleTimeString('es-AR', {
    hour: '2-digit',
    minute: '2-digit',
  })
  return withDate
    ? `${d.toLocaleDateString('es-AR', { day: 'numeric', month: 'short' })} ${t}`
    : t
}

export type MethodAmounts = Record<MethodBucket, number>

const zeroAmounts = (): MethodAmounts => ({
  cash: 0,
  transfer: 0,
  mercadopago: 0,
  uala: 0,
  brubank: 0,
  other: 0,
})

export const ENTRY_KIND_ROWS = [
  { key: 'deposit', label: 'Seña' },
  { key: 'balance', label: 'Saldo' },
  { key: 'full', label: 'Pago total' },
  { key: 'payment', label: 'Cobro sin tipo' },
  { key: 'counter', label: 'Mostrador' },
  { key: 'filament', label: 'Filamento' },
] as const satisfies readonly { key: EntryKind; label: string }[]

export interface BreakdownRow {
  key: EntryKind
  label: string
  byMethod: MethodAmounts
  total: number
}

// Cobrado del período: tipo (seña, saldo, mostrador…) × medio, con totales.
export function breakdownByKind(entries: readonly CashEntry[]) {
  const rows: BreakdownRow[] = ENTRY_KIND_ROWS.map((k) => ({
    key: k.key,
    label: k.label,
    byMethod: zeroAmounts(),
    total: 0,
  }))
  const fallback = rows.find((r) => r.key === 'payment')!
  const totals = zeroAmounts()
  let total = 0
  for (const e of entries) {
    const row = rows.find((r) => r.key === e.kind) ?? fallback
    const b = bucketOf(e.method)
    row.byMethod[b] += e.amount
    row.total += e.amount
    totals[b] += e.amount
    total += e.amount
  }
  return {
    rows: rows.filter((r) => r.key !== 'payment' || r.total !== 0),
    totals,
    total,
  }
}

// Salidas por medio. Los pasajes entre cuentas no son salidas: mueven plata.
export function outflowsByMethod(ms: readonly CashMovement[]): MethodAmounts {
  const out = zeroAmounts()
  for (const m of ms) {
    if (m.voided_at || m.kind === 'transfer') continue
    out[bucketOf(m.method)] += m.amount
  }
  return out
}

export interface OpenOrder {
  orderId: string
  title: string
  status: string
  paid: number
  pendingBalance: number
}

// Señas que quedan (cobrado en pedidos sin entregar) y saldos por cobrar.
export function splitOpenOrders(rows: readonly OpenOrder[]) {
  const deposits = rows.filter(
    (o) => o.status !== 'delivered' && o.status !== 'cancelled' && o.paid > 0,
  )
  const balances = rows.filter(
    (o) => o.status !== 'cancelled' && o.pendingBalance > 0,
  )
  return {
    deposits,
    balances,
    depositsTotal: deposits.reduce((s, o) => s + o.paid, 0),
    balancesTotal: balances.reduce((s, o) => s + o.pendingBalance, 0),
  }
}

// Un pasaje aparece tanto en la cuenta de origen como en la de destino.
export function filterTimeline(
  rows: readonly TimelineRow[],
  method: AccountMethod | 'all',
): TimelineRow[] {
  if (method === 'all') return [...rows]
  return rows.filter((r) => {
    if (r.type === 'entry') return bucketOf(r.entry.method) === method
    if (r.type === 'count') return r.count.method === method
    return r.movement.method === method || r.movement.to_method === method
  })
}

export function routeLabel(m: CashMovement): string {
  return m.kind === 'transfer'
    ? `${accountLabel(m.method)} → ${accountLabel(m.to_method)}`
    : `de ${accountLabel(m.method)}`
}
