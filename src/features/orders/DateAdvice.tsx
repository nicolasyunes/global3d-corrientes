import Icon from '@/components/Icon'
import {
  checkDate,
  commitments,
  dayName,
  orderHours,
  parseHours,
  pendingFraction,
  suggestDate,
} from '@/features/capacity/capacity'
import type { WorkLoadState } from '@/features/capacity/useWorkLoad'
import type { OrderDraft } from './orderDraft'
import { toISODate } from './validation'

// "Sugerida: lunes 4" and a warning when the chosen day can't take it. Only
// advice: it never changes the date by itself nor blocks saving.
export default function DateAdvice({
  orderId,
  draft,
  load,
  failed,
  onPick,
}: {
  orderId: string | null
  draft: OrderDraft
  load: WorkLoadState | null
  failed: boolean
  onPick: (date: string) => void
}) {
  if (!load)
    return failed ? (
      <p className="omodal__hint muted">No se pudo calcular la fecha.</p>
    ) : null
  // Being edited after it was printed: nothing left to plan.
  const own = orderId ? load.orders.find((o) => o.id === orderId) : undefined
  if (orderId && !own) return null

  const now = new Date()
  const today = toISODate(now)
  const work = commitments(load.orders, load.progress, now, load.cfg, orderId)
  const hours =
    orderHours(
      {
        print_size: draft.printSize,
        print_hours: parseHours(draft.printHours),
      },
      load.cfg,
    ) * pendingFraction(orderId ? load.progress[orderId] : undefined)
  if (hours <= 0) return null
  const request = {
    hours,
    group: draft.machineGroup,
    post: draft.ppSand || draft.ppPaint,
  }
  const suggested = suggestDate(request, work, now, load.cfg)
  const check = draft.dueDate
    ? checkDate({ ...request, due: draft.dueDate }, work, now, load.cfg)
    : 'ok'
  const day = draft.dueDate ? dayName(draft.dueDate, today) : ''

  return (
    <div className="pplan-date">
      {suggested ? (
        <button
          type="button"
          className="chip"
          aria-pressed={draft.dueDate === suggested}
          onClick={() => onPick(suggested)}
        >
          <Icon name="calendar" size={16} />
          Sugerida: {dayName(suggested, today)}
        </button>
      ) : (
        <p className="omodal__hint muted">
          No hay una fecha libre en los próximos 90 días.
        </p>
      )}
      {check !== 'ok' && (
        <p className="pplan-warn" role="status">
          {check === 'full'
            ? `El ${day} está lleno.`
            : `No da el tiempo para el ${day}.`}
          {suggested && ` Primera fecha libre: ${dayName(suggested, today)}.`}
        </p>
      )}
    </div>
  )
}
