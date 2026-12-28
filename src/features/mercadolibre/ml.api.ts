import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import type { MlOrderItem, PriceRule } from './ml'

// Las tablas ml_* y price_rules las creó el gestor de MercadoLibre y todavía no
// están en database.types.ts (falta correr `npm run gen:types`). Hasta entonces
// se consultan con el cliente sin tipar y los tipos se declaran acá.
const db = supabase as unknown as SupabaseClient

function fail(error: { message: string }): never {
  throw new Error(error.message)
}

export interface MlOrder {
  ml_order_id: number
  pack_id: number | null
  sale_id: string | null
  status: string | null
  buyer_nickname: string | null
  shipping_status: string | null
  handling_limit: string | null
  items: MlOrderItem[] | null
  created_at: string
}

export interface MlListing {
  id: string
  family_id: string | null
  product_id: string | null
  ml_item_id: string
  status: string
  title: string | null
  ml_price: number | null
  ml_stock: number | null
  permalink: string | null
  needs_review: boolean
  last_synced_at: string | null
}

export interface MlTaskRun {
  task: 'ventas' | 'sync'
  ran_at: string
  ok: boolean
  summary: Record<string, unknown> | null
}

export interface ProductPriceRow {
  product_id: string
  name: string
  price_web: number
  price_efectivo: number
  price_ml: number
  efectivo_manual: boolean
  ml_manual: boolean
  unit_cost: number | null
}

export interface FamilyWithProducts {
  id: string
  name: string
  slug: string
  sale_mode: string | null
  lead_days: number | null
  published: boolean
  shop_family_products: {
    position: number | null
    products: {
      id: string
      name: string
      stock_quantity: number | null
      active: boolean
      sell_ml: boolean
    } | null
  }[]
}

export interface PriceOverride {
  product_id: string
  channel: 'ml' | 'efectivo'
  price: number
  products: { name: string } | null
}

// Ventas de ML sin entregar (las que el taller todavía tiene que preparar o despachar).
export async function listPendingDispatches(): Promise<MlOrder[]> {
  const { data, error } = await db
    .from('ml_orders')
    .select(
      'ml_order_id, pack_id, sale_id, status, buyer_nickname, shipping_status, handling_limit, items, created_at',
    )
    .eq('voided', false)
    .or(
      'shipping_status.is.null,shipping_status.not.in.(delivered,not_delivered,cancelled)',
    )
    .order('handling_limit', { ascending: true, nullsFirst: false })
  if (error) fail(error)
  return (data ?? []) as MlOrder[]
}

export async function latestRuns(): Promise<MlTaskRun[]> {
  const { data, error } = await db
    .from('ml_task_runs')
    .select('task, ran_at, ok, summary')
    .order('ran_at', { ascending: false })
    .limit(10)
  if (error) fail(error)
  return (data ?? []) as MlTaskRun[]
}

export async function listListings(): Promise<MlListing[]> {
  const { data, error } = await db
    .from('ml_listings')
    .select(
      'id, family_id, product_id, ml_item_id, status, title, ml_price, ml_stock, permalink, needs_review, last_synced_at',
    )
    .neq('status', 'closed')
  if (error) fail(error)
  return (data ?? []) as MlListing[]
}

export async function listFamilies(): Promise<FamilyWithProducts[]> {
  const { data, error } = await db
    .from('shop_families')
    .select(
      'id, name, slug, sale_mode, lead_days, published, shop_family_products(position, products(id, name, stock_quantity, active, sell_ml))',
    )
    .eq('published', true)
    .order('position', { ascending: true })
  if (error) fail(error)
  // products es una relación muchos-a-uno: PostgREST devuelve un objeto, no un array.
  return (data ?? []) as unknown as FamilyWithProducts[]
}

export async function listProductPrices(): Promise<ProductPriceRow[]> {
  const { data, error } = await db
    .from('v_product_prices')
    .select('*')
    .order('name', { ascending: true })
  if (error) fail(error)
  return (data ?? []).map((r: Record<string, unknown>) => ({
    ...r,
    price_web: Number(r.price_web),
    price_efectivo: Number(r.price_efectivo),
    price_ml: Number(r.price_ml),
    unit_cost: r.unit_cost == null ? null : Number(r.unit_cost),
  })) as ProductPriceRow[]
}

export async function listPriceRules(): Promise<PriceRule[]> {
  const { data, error } = await db
    .from('price_rules')
    .select('channel, markup_pct, fixed_add, round_to, fee_pct, fee_fixed')
  if (error) fail(error)
  return (data ?? []).map((r: Record<string, unknown>) => ({
    channel: r.channel,
    markup_pct: Number(r.markup_pct),
    fixed_add: Number(r.fixed_add),
    round_to: Number(r.round_to),
    fee_pct: Number(r.fee_pct ?? 0),
    fee_fixed: Number(r.fee_fixed ?? 0),
  })) as PriceRule[]
}

export async function savePriceRule(rule: PriceRule): Promise<void> {
  const { error } = await db
    .from('price_rules')
    .update({
      markup_pct: rule.markup_pct,
      fixed_add: rule.fixed_add,
      round_to: rule.round_to,
      fee_pct: rule.fee_pct ?? 0,
      fee_fixed: rule.fee_fixed ?? 0,
    })
    .eq('channel', rule.channel)
  if (error) fail(error)
}

export async function listOverrides(): Promise<PriceOverride[]> {
  const { data, error } = await db
    .from('product_prices')
    .select('product_id, channel, price, products(name)')
    .order('channel', { ascending: true })
  if (error) fail(error)
  return (data ?? []) as unknown as PriceOverride[]
}

export async function saveOverride(
  productId: string,
  channel: 'ml' | 'efectivo',
  price: number,
): Promise<void> {
  const { error } = await db
    .from('product_prices')
    .upsert({ product_id: productId, channel, price })
  if (error) fail(error)
}

export async function deleteOverride(
  productId: string,
  channel: 'ml' | 'efectivo',
): Promise<void> {
  const { error } = await db
    .from('product_prices')
    .delete()
    .eq('product_id', productId)
    .eq('channel', channel)
  if (error) fail(error)
}

// Ajustes del gestor (tabla gestor_config): actualización automática de ML,
// caja por defecto y alerta de stock bajo.
export interface GestorConfig {
  ml_auto: { stock: boolean; precio: boolean }
  ml_envio: { largo: number; ancho: number; alto: number; peso_g: number }
  stock_alert: { umbral: number; min_vendidos_30d: number }
}

export const DEFAULT_CONFIG: GestorConfig = {
  ml_auto: { stock: false, precio: false },
  ml_envio: { largo: 25, ancho: 25, alto: 25, peso_g: 500 },
  stock_alert: { umbral: 1, min_vendidos_30d: 2 },
}

export async function loadGestorConfig(): Promise<GestorConfig> {
  const { data, error } = await db.from('gestor_config').select('key, value')
  if (error) fail(error)
  const out: GestorConfig = JSON.parse(JSON.stringify(DEFAULT_CONFIG))
  for (const row of (data ?? []) as { key: string; value: unknown }[])
    if (row.key in out)
      Object.assign(out[row.key as keyof GestorConfig], row.value as object)
  return out
}

export async function saveGestorConfig<K extends keyof GestorConfig>(
  key: K,
  value: GestorConfig[K],
): Promise<void> {
  const { error } = await db
    .from('gestor_config')
    .upsert({ key, value, updated_at: new Date().toISOString() })
  if (error) fail(error)
}
