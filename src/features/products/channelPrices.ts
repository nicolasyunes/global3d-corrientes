// Precios propios de un producto por canal (local y MercadoLibre). El precio
// web es base_price; sin precio manual, cada canal sale de su regla
// (price_rules). En la base, el canal del local se llama 'efectivo'.
import {
  deleteOverride,
  listOverrides,
  listPriceRules,
  saveOverride,
} from '@/features/mercadolibre/ml.api'
import type { PriceRule } from '@/features/mercadolibre/ml'
import { parseMoney } from '@/features/orders/orderDraft'

export type Channel = PriceRule['channel']
export type ChannelDraft = Record<Channel, string>

export const emptyChannelDraft = (): ChannelDraft => ({ efectivo: '', ml: '' })

export async function loadChannelPrices(
  productId: string | undefined,
): Promise<{ rules: PriceRule[]; draft: ChannelDraft }> {
  const [rules, overrides] = await Promise.all([
    listPriceRules(),
    productId ? listOverrides() : Promise.resolve([]),
  ])
  const draft = emptyChannelDraft()
  for (const o of overrides)
    if (o.product_id === productId) draft[o.channel] = String(Number(o.price))
  return { rules, draft }
}

export function channelPriceError(value: string): string | null {
  const price = parseMoney(value)
  return price === null || price > 0
    ? null
    : 'Ingresá un precio mayor que 0, o dejalo vacío.'
}

/** Guarda solo lo que cambió: vaciar un campo vuelve al precio automático. */
export async function saveChannelPrices(
  productId: string,
  draft: ChannelDraft,
  loaded: ChannelDraft,
): Promise<void> {
  for (const channel of ['efectivo', 'ml'] as const) {
    if (draft[channel].trim() === loaded[channel]) continue
    const price = parseMoney(draft[channel])
    if (price === null) await deleteOverride(productId, channel)
    else await saveOverride(productId, channel, price)
  }
}
