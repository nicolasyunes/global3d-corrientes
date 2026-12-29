import { describe, expect, it } from 'vitest'
import { channelReport, type ChannelSale } from './channels'

const item = (
  product_id: string | null,
  description: string,
  quantity: number,
  unit_price: number,
) => ({ product_id, description, quantity, unit_price })

const sale = (
  channel: string | null,
  amount: number,
  items: ReturnType<typeof item>[],
  voided_at: string | null = null,
): ChannelSale => ({ channel, amount, voided_at, sale_items: items })

describe('channelReport', () => {
  const costs = new Map<string, number | null>([
    ['vaso', 10000],
    ['mate', null],
  ])
  const sales = [
    sale('local', 24000, [item('vaso', 'Vaso Boca', 1, 24000)]),
    sale('local', 22000, [item('vaso', 'Vaso Boca', 1, 22000)]),
    sale('mercadolibre', 30000, [item('vaso', 'Vaso Boca', 1, 30000)]),
    sale('instagram', 12000, [item('mate', 'Mate', 1, 12000)]),
    sale(null, 5000, [item(null, 'Llavero', 2, 2500)]),
    sale('local', 99999, [item('vaso', 'Vaso Boca', 1, 99999)], '2026-12-01'),
  ]

  it('suma por canal, ordena por facturado y deja afuera lo anulado', () => {
    const r = channelReport(sales, costs, null)
    expect(r.total).toEqual({ count: 5, amount: 93000 })
    expect(r.rows.map((x) => x.key)).toEqual([
      'local',
      'mercadolibre',
      'instagram',
      'none',
    ])
    const local = r.rows.find((x) => x.key === 'local')!
    expect(local).toMatchObject({ count: 2, amount: 46000, units: 2 })
    expect(local.avgTicket).toBe(23000)
    expect(r.rows.find((x) => x.key === 'none')?.label).toBe('Sin canal')
  })

  it('el margen cuenta solo lo que tiene costo cargado', () => {
    const r = channelReport(sales, costs, null)
    // local: 46000 - 2 × 10000
    expect(r.rows.find((x) => x.key === 'local')?.margin).toBe(26000)
    expect(r.rows.find((x) => x.key === 'local')?.coverage).toBe(100)
    // Mate sin costo y Llavero sin producto: no hay margen que calcular.
    expect(r.rows.find((x) => x.key === 'instagram')?.margin).toBeNull()
    expect(r.rows.find((x) => x.key === 'none')?.margin).toBeNull()
  })

  it('en MercadoLibre descuenta la comisión estimada', () => {
    const r = channelReport(sales, costs, { fee_pct: 13, fee_fixed: 500 })
    // 30000 - 10000 - (30000 × 13% + 500) = 15600
    expect(r.rows.find((x) => x.key === 'mercadolibre')?.margin).toBe(15600)
    // Los otros canales no pagan comisión.
    expect(r.rows.find((x) => x.key === 'local')?.margin).toBe(26000)
  })

  it('lo más vendido: por unidades, con tope', () => {
    const many = [
      sale('local', 0, [
        item('a', 'A', 5, 1),
        item('b', 'B', 3, 1),
        item('c', 'C', 9, 1),
      ]),
    ]
    const r = channelReport(many, new Map(), null, 2)
    expect(r.top.local.map((p) => p.description)).toEqual(['C', 'A'])
  })
})
