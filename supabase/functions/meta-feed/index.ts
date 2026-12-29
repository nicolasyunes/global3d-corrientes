// meta-feed: lista de productos para el catálogo de Meta (Instagram Shopping y WhatsApp Business).
// Commerce Manager la lee sola, una vez por día, desde una dirección con clave:
//   https://<proyecto>.supabase.co/functions/v1/meta-feed?k=<clave>
// La clave está en gestor_config('meta_feed'). Solo lee: no modifica nada ni en la base ni en Meta.
// Publica únicamente lo que ya es público en la tienda (nombre, precio web, fotos, link).

import { createClient } from 'npm:@supabase/supabase-js@2'
import { buildFeed, type FeedProduct } from './feed.ts'

const SELECT =
  'id, name, base_price, stock_quantity, active, sell_instagram, image_url, ' +
  'product_images(url, position), ' +
  'shop_family_products(shop_families(id, slug, name, description, published, sale_mode, lead_days, category, images))'

function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

Deno.serve(async (req) => {
  if (req.method !== 'GET') return new Response(null, { status: 405 })

  const db = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false } },
  )

  const { data: cfg } = await db
    .from('gestor_config')
    .select('value')
    .eq('key', 'meta_feed')
    .maybeSingle()
  const token = (cfg?.value as { token?: string } | null)?.token ?? ''
  const given = new URL(req.url).searchParams.get('k') ?? ''
  if (!token || !same(given, token)) return new Response('No autorizado', { status: 401 })

  const { data, error } = await db
    .from('products')
    .select(SELECT)
    .eq('active', true)
    .eq('sell_instagram', true)
  if (error) return new Response(error.message, { status: 500 })

  const { csv, count } = buildFeed((data ?? []) as unknown as FeedProduct[])
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
      'X-Feed-Items': String(count),
    },
  })
})
