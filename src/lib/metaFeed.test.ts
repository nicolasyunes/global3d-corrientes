import { describe, expect, it } from 'vitest'
import {
  availability,
  buildFeed,
  COLUMNS,
  csvCell,
  toRow,
  type FeedFamily,
  type FeedProduct,
} from '../../supabase/functions/meta-feed/feed'

const family = (over: Partial<FeedFamily> = {}): FeedFamily => ({
  id: 'fam1',
  slug: 'vaso-camiseta',
  name: 'Vaso camiseta',
  description:
    'Vaso térmico impreso en 3D con los colores de tu equipo, ideal para regalar.',
  published: true,
  sale_mode: 'stock',
  lead_days: 3,
  category: 'vasos',
  images: null,
  ...over,
})

const product = (over: Partial<FeedProduct> = {}): FeedProduct => ({
  id: 'p1',
  name: 'Vaso Camiseta 650 ml, "Boca"',
  base_price: 24800,
  stock_quantity: 2,
  active: true,
  sell_instagram: true,
  image_url: null,
  product_images: [
    { url: 'https://x/2.jpg', position: 2 },
    { url: 'https://x/1.jpg', position: 1 },
  ],
  shop_family_products: [{ shop_families: family() }],
  ...over,
})

describe('availability', () => {
  it('con stock, sin stock pero fabricable, y agotado', () => {
    expect(availability(2, { sale_mode: 'stock', lead_days: 3 })).toBe(
      'in stock',
    )
    expect(availability(0, { sale_mode: 'stock', lead_days: 3 })).toBe(
      'available for order',
    )
    expect(availability(0, { sale_mode: 'stock', lead_days: 0 })).toBe(
      'out of stock',
    )
    expect(availability(5, { sale_mode: 'a_pedido', lead_days: 4 })).toBe(
      'available for order',
    )
  })
})

describe('toRow', () => {
  it('arma la fila con precio, link, fotos en orden y grupo de variantes', () => {
    const r = toRow(product())!
    expect(r.id).toBe('p1')
    expect(r.price).toBe('24800.00 ARS')
    expect(r.link).toBe('https://www.global3d.com.ar/p/vaso-camiseta')
    expect(r.image_link).toBe('https://x/1.jpg')
    expect(r.additional_image_link).toBe('https://x/2.jpg')
    expect(r.item_group_id).toBe('fam1')
    expect(r.availability).toBe('in stock')
    expect(r.brand).toBe('Global3D')
  })

  it('acepta la familia como un solo objeto (así la devuelve la base)', () => {
    const r = toRow(
      product({ shop_family_products: { shop_families: family() } }),
    )!
    expect(r.link).toBe('https://www.global3d.com.ar/p/vaso-camiseta')
    expect(r.item_group_id).toBe('fam1')
    expect(toRow(product({ shop_family_products: null }))).toBeNull()
  })

  it('deja afuera lo que no corresponde', () => {
    expect(toRow(product({ active: false }))).toBeNull()
    expect(toRow(product({ sell_instagram: false }))).toBeNull()
    expect(toRow(product({ base_price: null }))).toBeNull()
    expect(toRow(product({ base_price: 0 }))).toBeNull()
    expect(toRow(product({ product_images: [], image_url: null }))).toBeNull()
    expect(
      toRow(
        product({
          shop_family_products: [
            { shop_families: family({ published: false }) },
          ],
        }),
      ),
    ).toBeNull()
    expect(toRow(product({ shop_family_products: [] }))).toBeNull()
  })

  it('sin foto propia usa image_url y después la de la familia', () => {
    expect(
      toRow(product({ product_images: [], image_url: 'https://x/u.jpg' }))
        ?.image_link,
    ).toBe('https://x/u.jpg')
    expect(
      toRow(
        product({
          product_images: [],
          shop_family_products: [
            { shop_families: family({ images: ['https://x/f.jpg'] }) },
          ],
        }),
      )?.image_link,
    ).toBe('https://x/f.jpg')
  })

  it('nunca publica las notas internas del taller', () => {
    const r = toRow(
      product({
        shop_family_products: [
          { shop_families: family({ description: null }) },
        ],
      }),
    )!
    expect(r.description).toBe(
      'Vaso Camiseta 650 ml, "Boca". Global3D, Corrientes, Argentina.',
    )
  })
})

describe('buildFeed', () => {
  it('CSV con encabezado, comillas escapadas y ordenado por título', () => {
    const { csv, count } = buildFeed([
      product({ id: 'p2', name: 'Mate' }),
      product({ id: 'p1' }),
      product({ id: 'p3', active: false }),
    ])
    expect(count).toBe(2)
    const lines = csv.trimEnd().split('\n')
    expect(lines[0]).toBe(COLUMNS.join(','))
    expect(lines).toHaveLength(3)
    expect(lines[1].startsWith('p2,Mate,')).toBe(true)
    // El título con coma y comillas va entre comillas, con las comillas duplicadas.
    expect(lines[2]).toContain('"Vaso Camiseta 650 ml, ""Boca"""')
  })

  it('csvCell: saltos de línea y comas', () => {
    expect(csvCell('a\nb')).toBe('a b')
    expect(csvCell('a,b')).toBe('"a,b"')
    expect(csvCell(null)).toBe('')
  })
})
