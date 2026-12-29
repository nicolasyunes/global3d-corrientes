// Feed de productos para el catálogo de Meta (Instagram Shopping y WhatsApp Business).
// Parte pura, sin Deno ni base: la usa la función meta-feed y la prueban los tests.
// Formato: CSV con las columnas del catálogo de Meta
// (https://www.facebook.com/business/help/120325381656392).

export const STORE_URL = 'https://www.global3d.com.ar'

export interface FeedFamily {
  id: string
  slug: string
  name: string
  description: string | null
  published: boolean
  sale_mode: string | null
  lead_days: number | null
  category: string | null
  images: string[] | null
}

export interface FamilyLink {
  shop_families: FeedFamily | null
}

export interface FeedProduct {
  id: string
  name: string
  base_price: number | null
  stock_quantity: number | null
  active: boolean
  sell_instagram: boolean
  image_url: string | null
  product_images: { url: string; position: number | null }[] | null
  // Una lista, o un solo objeto cuando la base sabe que el producto está en una sola familia.
  shop_family_products: FamilyLink[] | FamilyLink | null
}

function asList<T>(value: T[] | T | null | undefined): T[] {
  return Array.isArray(value) ? value : value ? [value] : []
}

export const COLUMNS = [
  'id',
  'title',
  'description',
  'availability',
  'condition',
  'price',
  'link',
  'image_link',
  'additional_image_link',
  'brand',
  'item_group_id',
  'product_type',
  'quantity_to_sell_on_facebook',
] as const

export type Availability = 'in stock' | 'available for order' | 'out of stock'

// Con stock: disponible. Sin stock pero se fabrica: se puede encargar.
export function availability(
  stock: number | null,
  family: Pick<FeedFamily, 'sale_mode' | 'lead_days'>,
): Availability {
  if (family.sale_mode === 'a_pedido') return 'available for order'
  if ((stock ?? 0) > 0) return 'in stock'
  return (family.lead_days ?? 0) > 0 ? 'available for order' : 'out of stock'
}

export function csvCell(value: string | number | null | undefined): string {
  const text = String(value ?? '').replace(/\s*[\r\n]+\s*/g, ' ')
  return /[",]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function productLink(slug: string): string {
  return `${STORE_URL}/p/${slug}`
}

// Nunca se usa products.description: son las notas internas del taller.
function describe(p: FeedProduct, f: FeedFamily): string {
  const own = (f.description ?? '').trim()
  return own.length >= 20
    ? own
    : `${p.name}. Global3D, Corrientes, Argentina.`
}

export interface FeedRow {
  id: string
  title: string
  description: string
  availability: Availability
  condition: 'new'
  price: string
  link: string
  image_link: string
  additional_image_link: string
  brand: string
  item_group_id: string
  product_type: string
  quantity_to_sell_on_facebook: number
}

// Un producto entra al catálogo si está activo, se vende en Instagram, tiene
// precio, foto y está en una familia publicada en la tienda.
export function toRow(p: FeedProduct): FeedRow | null {
  if (!p.active || !p.sell_instagram) return null
  const price = Number(p.base_price)
  if (!(price > 0)) return null
  const family = asList(p.shop_family_products)
    .flatMap((x) => asList(x.shop_families))
    .find((f) => f.published)
  if (!family) return null

  const photos = [...asList(p.product_images)]
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .map((i) => i.url)
  const images = photos.length
    ? photos
    : p.image_url
      ? [p.image_url]
      : (family.images ?? [])
  if (images.length === 0) return null

  return {
    id: p.id,
    title: p.name.slice(0, 150),
    description: describe(p, family).slice(0, 4900),
    availability: availability(p.stock_quantity, family),
    condition: 'new',
    price: `${price.toFixed(2)} ARS`,
    link: productLink(family.slug),
    image_link: images[0],
    additional_image_link: images.slice(1, 10).join(','),
    brand: 'Global3D',
    item_group_id: family.id,
    product_type: family.category ?? '',
    quantity_to_sell_on_facebook: Math.max(Number(p.stock_quantity ?? 0), 0),
  }
}

export function buildFeed(products: readonly FeedProduct[]): {
  csv: string
  count: number
} {
  const rows = products
    .map(toRow)
    .filter((r): r is FeedRow => r !== null)
    .sort((a, b) => a.title.localeCompare(b.title, 'es'))
  const lines = [
    COLUMNS.join(','),
    ...rows.map((r) => COLUMNS.map((c) => csvCell(r[c])).join(',')),
  ]
  return { csv: lines.join('\n') + '\n', count: rows.length }
}
