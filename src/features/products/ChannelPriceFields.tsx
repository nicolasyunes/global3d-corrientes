import { rulePrice, type PriceRule } from '@/features/mercadolibre/ml'
import { parseMoney } from '@/features/orders/orderDraft'
import { pesos } from '@/features/sales/sales'
import { channelPriceError, type ChannelDraft } from './channelPrices'

const FIELDS = [
  { channel: 'efectivo', label: 'Precio en el local ($)' },
  { channel: 'ml', label: 'Precio en MercadoLibre ($)' },
] as const

export default function ChannelPriceFields({
  draft,
  onChange,
  rules,
  basePrice,
  isAdmin,
  showErrors,
}: {
  draft: ChannelDraft
  onChange: (next: ChannelDraft) => void
  rules: PriceRule[]
  basePrice: string
  isAdmin: boolean
  showErrors: boolean
}) {
  const base = parseMoney(basePrice)
  return (
    <div className="pform__row">
      {FIELDS.map(({ channel, label }) => {
        const rule = rules.find((r) => r.channel === channel)
        const error = showErrors ? channelPriceError(draft[channel]) : null
        const id = `product-price-${channel}`
        return (
          <div key={channel}>
            <label className="field-label" htmlFor={id}>
              {label}
            </label>
            <input
              id={id}
              className="input num"
              inputMode="decimal"
              placeholder="Automático"
              value={draft[channel]}
              readOnly={!isAdmin}
              title={isAdmin ? undefined : 'Solo el admin cambia el precio'}
              onChange={(e) =>
                onChange({ ...draft, [channel]: e.target.value })
              }
              aria-invalid={Boolean(error)}
            />
            {error ? (
              <p className="pform__err">{error}</p>
            ) : (
              draft[channel].trim() === '' &&
              rule &&
              base !== null &&
              base > 0 && (
                <p className="muted pform__hint">
                  {`Automático: ${pesos(rulePrice(base, rule))}`}
                </p>
              )
            )}
          </div>
        )
      })}
    </div>
  )
}
