import { useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '@/components/Icon'
import { GROUP_LABEL, hoursText } from '@/features/capacity/capacity'
import FilamentPicker from '@/features/filaments/FilamentPicker'
import { Dot } from '@/features/filaments/parts'
import { publicImageUrl } from '@/features/orders/orderImages.api'
import { TO_PAINT } from '@/features/production/pieces'
import LiveStatus from './LiveStatus'
import type {
  JobResult,
  LiveRow,
  Printer,
  PrintJobRow,
  StartJob,
} from './machines.api'
import ManualJob from './ManualJob'
import { whenText, type Option, type StockProduct } from './recommend'

export interface ColorInfo {
  name: string
  swatch: string
}

const HOUR = 3_600_000

function RunningJob({
  job,
  now,
  busy,
  onFinish,
}: {
  job: PrintJobRow
  now: Date
  busy: boolean
  onFinish: (result: JobResult) => void
}) {
  const start = new Date(job.started_at).getTime()
  const end = new Date(job.expected_end)
  const left = (end.getTime() - now.getTime()) / HOUR
  const done = Math.min(
    100,
    Math.max(0, ((now.getTime() - start) / (end.getTime() - start)) * 100),
  )
  return (
    <div className="mq-running">
      <strong>
        {job.order_id ? (
          <Link to={`/admin/orders/${job.order_id}`}>{job.label}</Link>
        ) : (
          job.label
        )}
        {job.product_id && job.quantity > 1 && ` ×${job.quantity}`}
      </strong>
      <span className="mq-bar" aria-hidden="true">
        <i style={{ width: `${done}%` }} />
      </span>
      <p className={left <= 0 ? 'mq-ended' : 'muted'}>
        {left > 0
          ? `Termina ${whenText(end, now)} · faltan ${hoursText(left)}`
          : `Tendría que haber terminado ${whenText(end, now)}`}
      </p>
      <div className="mq-actions">
        <button
          type="button"
          className="btn btn--teal btn--sm"
          disabled={busy}
          onClick={() => onFinish('ok')}
        >
          <Icon name="check" size={16} />
          Salió bien
        </button>
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          disabled={busy}
          onClick={() => {
            if (window.confirm(`¿Falló "${job.label}"? Vuelve a la cola.`))
              onFinish('failed')
          }}
        >
          Falló
        </button>
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          disabled={busy}
          onClick={() => {
            if (
              window.confirm(
                `¿Quitar "${job.label}" de la máquina? Vuelve a la cola y no cuenta como falla.`,
              )
            )
              onFinish('cancelled')
          }}
        >
          Quitar
        </button>
      </div>
    </div>
  )
}

export default function MachineCard({
  printer,
  live,
  job,
  options,
  products,
  colors,
  now,
  busy,
  onStart,
  onFinish,
  onLoaded,
  onActive,
}: {
  printer: Printer
  live?: LiveRow
  job: PrintJobRow | undefined
  options: readonly Option[]
  products: readonly StockProduct[]
  colors: ReadonlyMap<string, ColorInfo>
  now: Date
  busy: boolean
  onStart: (job: StartJob, option?: Option) => void
  onFinish: (job: PrintJobRow, result: JobResult) => void
  onLoaded: (ids: string[]) => void
  onActive: (active: boolean) => void
}) {
  const [manual, setManual] = useState(false)
  const [picking, setPicking] = useState(false)
  const loaded = printer.loaded.filter((id) => colors.has(id))

  return (
    <section
      className="mq-card"
      data-state={job ? 'busy' : printer.active ? 'free' : 'off'}
      aria-label={printer.name}
    >
      <header>
        <h2>{printer.name}</h2>
        <small className="muted">
          {printer.model} · {GROUP_LABEL[printer.group]}
        </small>
        <span className="mq-state">
          {job ? 'Imprimiendo' : printer.active ? 'Libre' : 'Fuera de servicio'}
        </span>
      </header>

      {live && <LiveStatus live={live} />}

      {job && (
        <RunningJob
          job={job}
          now={now}
          busy={busy}
          onFinish={(result) => onFinish(job, result)}
        />
      )}

      {!job && printer.active && !manual && (
        <>
          {options.length === 0 ? (
            <p className="muted">No hay nada para poner en esta máquina.</p>
          ) : (
            <ol className="mq-options">
              {options.map((o) => (
                <li key={o.job.key}>
                  {o.job.thumbnailPath && (
                    <img src={publicImageUrl(o.job.thumbnailPath)} alt="" />
                  )}
                  <div>
                    <strong>
                      {o.job.orderId ? (
                        <Link to={`/admin/orders/${o.job.orderId}`}>
                          {o.job.label}
                        </Link>
                      ) : (
                        `${o.job.label}${o.job.quantity > 1 ? ` ×${o.job.quantity}` : ''}`
                      )}
                    </strong>
                    <small className="muted">
                      {o.job.detail} · {hoursText(o.job.hours)}
                    </small>
                    <small>{o.reasons.join(' · ')}</small>
                  </div>
                  <button
                    type="button"
                    className="btn btn--dark btn--sm"
                    aria-label={`Empezar ${o.job.label} en ${printer.name}`}
                    disabled={busy}
                    onClick={() =>
                      onStart(
                        {
                          printerId: printer.id,
                          plateId: o.job.plateId,
                          orderId: o.job.orderId,
                          productId: o.job.productId,
                          label: o.job.label,
                          hours: o.job.hours,
                          quantity: o.job.quantity,
                        },
                        o,
                      )
                    }
                  >
                    Empezar
                  </button>
                </li>
              ))}
            </ol>
          )}
          <button
            type="button"
            className="btn btn--ghost btn--sm mq-other"
            onClick={() => setManual(true)}
          >
            <Icon name="plus" size={16} />
            Poner otra cosa
          </button>
        </>
      )}
      {!job && printer.active && manual && (
        <ManualJob
          printerId={printer.id}
          products={products}
          busy={busy}
          onStart={(j) => {
            setManual(false)
            onStart(j)
          }}
          onCancel={() => setManual(false)}
        />
      )}

      <footer>
        <span className="mq-loaded">
          {loaded.length === 0 && (
            <span className="muted">Sin colores anotados</span>
          )}
          {loaded.map((id) => (
            <button
              key={id}
              type="button"
              className="chip"
              aria-label={`Quitar ${colors.get(id)!.name} de ${printer.name}`}
              title="Quitar"
              disabled={busy}
              onClick={() => onLoaded(printer.loaded.filter((x) => x !== id))}
            >
              <Dot swatch={colors.get(id)!.swatch} />
              {colors.get(id)!.name}
            </button>
          ))}
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            aria-expanded={picking}
            onClick={() => setPicking((v) => !v)}
          >
            {picking ? 'Cerrar' : 'Agregar color'}
          </button>
        </span>
        {!job && (
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            disabled={busy}
            onClick={() => onActive(!printer.active)}
          >
            {printer.active ? 'Fuera de servicio' : 'Volver a usar'}
          </button>
        )}
      </footer>
      {picking && (
        <FilamentPicker
          pieceLabel={printer.name}
          value={null}
          toPaintLabel={TO_PAINT}
          onPick={({ filamentId }) => {
            setPicking(false)
            if (filamentId)
              onLoaded([...new Set([...printer.loaded, filamentId])])
          }}
        />
      )}
    </section>
  )
}
