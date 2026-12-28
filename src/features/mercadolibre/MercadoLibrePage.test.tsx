import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

const { soon, saveOverrideMock } = vi.hoisted(() => ({
  soon: new Date(Date.now() + 3 * 3_600_000).toISOString(),
  saveOverrideMock: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/features/operators/operator-context', () => ({
  useOperator: () => ({ isAdmin: true }),
}))

vi.mock('./ml.api', () => ({
  latestRuns: vi.fn().mockResolvedValue([
    {
      task: 'ventas',
      ran_at: new Date().toISOString(),
      ok: true,
      summary: { registradas: 2 },
    },
  ]),
  listPendingDispatches: vi.fn().mockResolvedValue([
    {
      ml_order_id: 2000001,
      pack_id: null,
      sale_id: 's1',
      status: 'paid',
      buyer_nickname: 'COMPRADOR1',
      shipping_status: 'ready_to_ship',
      handling_limit: soon,
      created_at: soon,
      items: [
        {
          product_id: 'p1',
          description: 'Vaso Camiseta River',
          quantity: 2,
          stock_descontado: 0,
        },
      ],
    },
  ]),
  listFamilies: vi.fn().mockResolvedValue([
    {
      id: 'f1',
      name: 'Vaso camiseta',
      slug: 'vaso-camiseta',
      sale_mode: 'stock',
      lead_days: 3,
      published: true,
      shop_family_products: [
        {
          position: 0,
          products: {
            id: 'p1',
            name: 'Vaso Camiseta River',
            stock_quantity: 0,
            active: true,
          },
        },
        {
          position: 1,
          products: {
            id: 'p2',
            name: 'Vaso Camiseta Boca',
            stock_quantity: 4,
            active: true,
          },
        },
        {
          position: 2,
          products: {
            id: 'p3',
            name: 'Vaso Camiseta Mandiyu',
            stock_quantity: 2,
            active: true,
            sell_ml: false,
          },
        },
      ],
    },
  ]),
  listListings: vi.fn().mockResolvedValue([
    {
      id: 'l1',
      family_id: 'f1',
      product_id: 'p2',
      ml_item_id: 'MLA1',
      status: 'active',
      title: 'Vaso Camiseta Boca',
      ml_price: 20000,
      ml_stock: 4,
      permalink: 'https://articulo.mercadolibre.com.ar/MLA-1',
      needs_review: false,
      last_synced_at: null,
    },
  ]),
  listProductPrices: vi.fn().mockResolvedValue([
    {
      product_id: 'p1',
      name: 'Vaso Camiseta River',
      price_web: 20000,
      price_efectivo: 18000,
      price_ml: 24000,
      efectivo_manual: false,
      ml_manual: false,
    },
    {
      product_id: 'p2',
      name: 'Vaso Camiseta Boca',
      price_web: 20000,
      price_efectivo: 18000,
      price_ml: 24000,
      efectivo_manual: false,
      ml_manual: false,
      unit_cost: 10000,
    },
    {
      product_id: 'p3',
      name: 'Vaso Camiseta Mandiyu',
      price_web: 20000,
      price_efectivo: 18000,
      price_ml: 24000,
      efectivo_manual: false,
      ml_manual: false,
      unit_cost: null,
    },
  ]),
  listPriceRules: vi.fn().mockResolvedValue([
    {
      channel: 'ml',
      markup_pct: 20,
      fixed_add: 0,
      round_to: 100,
      fee_pct: 13,
      fee_fixed: 0,
    },
    { channel: 'efectivo', markup_pct: -10, fixed_add: 0, round_to: 100 },
  ]),
  saveOverride: saveOverrideMock,
  deleteOverride: vi.fn().mockResolvedValue(undefined),
  DEFAULT_CONFIG: {
    ml_auto: { stock: false, precio: false },
    ml_envio: { largo: 25, ancho: 25, alto: 25, peso_g: 500 },
    stock_alert: { umbral: 1, min_vendidos_30d: 2 },
  },
  loadGestorConfig: vi.fn().mockResolvedValue({
    ml_auto: { stock: false, precio: false },
    ml_envio: { largo: 25, ancho: 25, alto: 25, peso_g: 500 },
    stock_alert: { umbral: 1, min_vendidos_30d: 2 },
  }),
  saveGestorConfig: vi.fn(),
}))

import MercadoLibrePage from './MercadoLibrePage'

describe('MercadoLibrePage', () => {
  it('despachos: urgencia y lo que hay que imprimir', async () => {
    render(
      <MemoryRouter>
        <MercadoLibrePage />
      </MemoryRouter>,
    )
    expect(await screen.findByText('Despachar hoy')).toBeInTheDocument()
    expect(screen.getByText('A fabricar para ML')).toBeInTheDocument()
    expect(
      screen.getByText(/Imprimir: 2× Vaso Camiseta River/),
    ).toBeInTheDocument()
    expect(screen.getByText(/Ventas registradas/)).toBeInTheDocument()
  })

  it('publicaciones: estado, plazo y diferencia de precio', async () => {
    render(
      <MemoryRouter initialEntries={['/?tab=publicaciones']}>
        <MercadoLibrePage />
      </MemoryRouter>,
    )
    expect(await screen.findByText('Vaso Camiseta Boca')).toBeInTheDocument()
    expect(screen.getByText('Publicada')).toBeInTheDocument()
    expect(screen.getAllByText('Sin publicar')).toHaveLength(2)
    // River no tiene stock pero se fabrica en 3 días: ML publica 3 unidades.
    expect(screen.getByText(/se fabrica en 3 días/)).toBeInTheDocument()
    // Boca está publicado a $20.000 y debería estar a $24.000 (+20%).
    expect(screen.getByText('publicado $20.000')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Sin publicar/ }))
    expect(screen.queryByText('Vaso Camiseta Boca')).toBeNull()
  })

  it('publicaciones: margen, tilde apagado y precio propio con el lápiz', async () => {
    render(
      <MemoryRouter initialEntries={['/?tab=publicaciones']}>
        <MercadoLibrePage />
      </MemoryRouter>,
    )
    await screen.findByText('Vaso Camiseta Boca')
    // Mandiyu tiene el tilde "vender en ML" apagado.
    expect(
      screen.getByText('No se vende en ML (tilde apagado)'),
    ).toBeInTheDocument()
    // Boca: $24.000 menos 13% de comisión menos $10.000 de costo = $10.880 (45%).
    expect(screen.getByText('$10.880 (45%)')).toBeInTheDocument()
    // Sin costo cargado no se puede calcular.
    expect(screen.getAllByText('Cargá el costo').length).toBeGreaterThan(0)

    fireEvent.click(
      screen.getByLabelText('Cambiar el precio en ML de Vaso Camiseta Boca'),
    )
    fireEvent.change(
      screen.getByLabelText('Precio en ML de Vaso Camiseta Boca'),
      { target: { value: '25000' } },
    )
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() =>
      expect(saveOverrideMock).toHaveBeenCalledWith('p2', 'ml', 25000),
    )
  })
})
