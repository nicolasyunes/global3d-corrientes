import {
  capacityUntil,
  GROUP_LABEL,
  hoursText,
  MACHINE_GROUPS,
  occupancy,
  type Commitment,
  type WorkshopConfig,
} from './capacity'
import './capacity.css'

const pct = (share: number) =>
  Number.isFinite(share) ? `${Math.round(share * 100)}%` : 'sin máquinas'

// How full the busiest kind of machine is up to that day. Color is only a
// hint: the number is always written.
export default function LoadBar({
  day,
  work,
  now,
  cfg,
}: {
  day: string
  work: readonly Commitment[]
  now: Date
  cfg: WorkshopConfig
}) {
  const rows = MACHINE_GROUPS.map((group) => ({
    group,
    share: occupancy(day, group, work, now, cfg),
    capacity: capacityUntil(day, group, now, cfg),
    hours: work
      .filter((c) => c.group === group && c.by <= day)
      .reduce((n, c) => n + c.hours, 0),
  }))
  const worst = rows.reduce((a, b) => (b.share > a.share ? b : a))
  const tone =
    worst.share > 1 ? 'over' : worst.share > cfg.target ? 'tight' : 'ok'
  const detail = rows
    .map(
      (r) =>
        `${GROUP_LABEL[r.group]}: ${pct(r.share)} (${hoursText(r.hours)} de ${hoursText(r.capacity)})`,
    )
    .join('\n')
  return (
    <div className="cap-load" data-tone={tone} title={detail}>
      <span className="cap-load__bar" aria-hidden="true">
        <i style={{ width: `${Math.min(100, worst.share * 100)}%` }} />
      </span>
      <span className="num">{pct(worst.share)} ocupado</span>
      {rows
        .filter((r) => r.hours > 0)
        .map((r) => (
          <small key={r.group}>
            {GROUP_LABEL[r.group]} {pct(r.share)}
          </small>
        ))}
    </div>
  )
}
