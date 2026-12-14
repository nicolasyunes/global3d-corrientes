import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => {
  const rpcCalls: { fn: string; args: Record<string, unknown> }[] = []
  const rpcData: Record<string, unknown> = {}
  const rpcError: Record<string, string> = {}
  const fromCalls: { table: string; filters: unknown[][] }[] = []
  const tableData: Record<string, unknown[]> = {}
  function builder(
    resolveWith: () => { data: unknown; error: unknown },
    filters: unknown[][],
  ) {
    const q = {
      select: () => q,
      gte: (...a: unknown[]) => (filters.push(['gte', ...a]), q),
      lt: (...a: unknown[]) => (filters.push(['lt', ...a]), q),
      is: (...a: unknown[]) => (filters.push(['is', ...a]), q),
      not: (...a: unknown[]) => (filters.push(['not', ...a]), q),
      order: () => q,
      range: () => q,
      then: (resolve: (v: unknown) => void) => resolve(resolveWith()),
    }
    return q
  }
  function rpc(fn: string, args: Record<string, unknown>) {
    rpcCalls.push({ fn, args })
    return builder(
      () =>
        rpcError[fn]
          ? { data: null, error: { message: rpcError[fn] } }
          : { data: rpcData[fn] ?? null, error: null },
      [],
    )
  }
  function from(table: string) {
    const entry = { table, filters: [] as unknown[][] }
    fromCalls.push(entry)
    return builder(
      () => ({ data: tableData[table] ?? [], error: null }),
      entry.filters,
    )
  }
  return { rpcCalls, rpcData, rpcError, fromCalls, tableData, rpc, from }
})

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: h.rpc, from: h.from } }))

import {
  getCashExpected,
  listCashCounts,
  listCashEntries,
  listUnpaidDeliveries,
  registerCashCount,
  registerCashMovement,
  voidCashCount,
} from './cash.api'

const FROM = new Date(2026, 10, 19)
const TO = new Date(2026, 10, 20)

describe('cash.api', () => {
  beforeEach(() => {
    h.rpcCalls.length = 0
    h.fromCalls.length = 0
    for (const o of [h.rpcData, h.rpcError, h.tableData])
      for (const k of Object.keys(o)) delete o[k]
  })

  it('listCashEntries pide el período y pasa los montos a número', async () => {
    h.rpcData.cash_entries = [
      {
        at: '2026-11-19T12:00:00Z',
        source: 'sale',
        ref_id: 's1',
        order_id: null,
        label: 'Venta · Vaso',
        method: 'cash',
        amount: '1500.00',
        operator_id: null,
      },
    ]
    const out = await listCashEntries(FROM, TO)
    expect(h.rpcCalls[0]).toEqual({
      fn: 'cash_entries',
      args: { p_from: FROM.toISOString(), p_to: TO.toISOString() },
    })
    expect(out[0].amount).toBe(1500)
  })

  it('getCashExpected devuelve la primera fila con números', async () => {
    h.rpcData.cash_expected = [
      {
        expected: '1900',
        base: '1000',
        since: '2026-11-19T09:00:00Z',
        cash_in: '1000',
        cash_out: '100',
      },
    ]
    expect(await getCashExpected()).toEqual({
      expected: 1900,
      base: 1000,
      since: '2026-11-19T09:00:00Z',
      cash_in: 1000,
      cash_out: 100,
    })
  })

  it('listCashCounts convierte montos', async () => {
    h.rpcData.cash_counts_between = [
      {
        id: 'c1',
        at: 'x',
        counted: '900',
        expected: '1000',
        difference: '-100',
        note: null,
        operator_id: null,
        voided_at: null,
        void_reason: null,
        expected_now: '1000',
      },
    ]
    const [c] = await listCashCounts(FROM, TO)
    expect([c.counted, c.expected, c.difference, c.expected_now]).toEqual([
      900, 1000, -100, 1000,
    ])
  })

  it('listUnpaidDeliveries deja solo entregas con saldo', async () => {
    h.tableData.sales = [
      {
        sold_at: '2026-11-19T10:00:00Z',
        order_id: 'o1',
        orders: { id: 'o1', title: 'Trofeos', pending_balance: 5000 },
      },
      {
        sold_at: '2026-11-19T11:00:00Z',
        order_id: 'o2',
        orders: { id: 'o2', title: 'Vasos', pending_balance: 0 },
      },
      {
        sold_at: '2026-11-19T12:00:00Z',
        order_id: 'o3',
        orders: { id: 'o3', title: null, pending_balance: null },
      },
    ]
    const out = await listUnpaidDeliveries(FROM, TO)
    expect(out).toEqual([
      {
        orderId: 'o1',
        title: 'Trofeos',
        balance: 5000,
        at: '2026-11-19T10:00:00Z',
      },
    ])
    const q = h.fromCalls.find((c) => c.table === 'sales')!
    expect(q.filters).toContainEqual(['not', 'order_id', 'is', null])
    expect(q.filters).toContainEqual(['is', 'voided_at', null])
  })

  it('registerCashMovement manda los parámetros de la función', async () => {
    h.rpcData.register_cash_movement = {
      id: 'm1',
      at: 'x',
      kind: 'refund',
      amount: '300',
      reason: 'seña',
      order_id: 'o1',
      sale_id: null,
      operator_id: 'op1',
      voided_at: null,
      void_reason: null,
    }
    const m = await registerCashMovement(
      { kind: 'refund', amount: 300, reason: 'seña', orderId: 'o1' },
      'op1',
    )
    expect(h.rpcCalls[0]).toEqual({
      fn: 'register_cash_movement',
      args: {
        p_kind: 'refund',
        p_amount: 300,
        p_reason: 'seña',
        p_operator: 'op1',
        p_order: 'o1',
        p_sale: null,
      },
    })
    expect(m.amount).toBe(300)
  })

  it('registerCashCount devuelve el corte con expected_now = expected', async () => {
    h.rpcData.register_cash_count = {
      id: 'c1',
      at: 'x',
      counted: '900',
      expected: '1000',
      difference: '-100',
      note: null,
      operator_id: 'op1',
      voided_at: null,
      void_reason: null,
    }
    const c = await registerCashCount(900, 'op1', '  ')
    expect(h.rpcCalls[0].args).toEqual({
      p_counted: 900,
      p_operator: 'op1',
      p_note: null,
    })
    expect(c.expected_now).toBe(1000)
  })

  it('los errores de la base llegan con su mensaje', async () => {
    h.rpcError.void_cash_count =
      'Solo un admin puede anular movimientos de caja'
    await expect(voidCashCount('c1', 'op2', 'x')).rejects.toThrow(
      'Solo un admin',
    )
  })
})
