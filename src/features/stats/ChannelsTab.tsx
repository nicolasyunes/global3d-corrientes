import { useEffect, useMemo, useState } from 'react'
import { pesos } from '@/features/sales/sales'
import { channelReport } from './channels'
import { loadChannelsData, type ChannelsData } from './channels.api'
import { periodRange, type PeriodKind } from './stats'

const PERIODS: { kind: PeriodKind; label: string }[] = [
  { kind: 'week', label: 'Semana' },
  { kind: 'month', label: 'Mes' },
  { kind: 'year', label: 'Año' },
]

// Ventas por canal: dónde se vende, cuánto y qué. Solo lo ve el admin.
export default function ChannelsTab() {
  const [kind, setKind] = useState<PeriodKind>('month')
  const [data, setData] = useState<ChannelsData | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')

  useEffect(() => {
    let cancelled = false
    setStatus('loading')
    loadChannelsData(periodRange(kind, new Date()))
      .then((d) => {
        if (cancelled) return
        setData(d)
        setStatus('ready')
      })
      .catch(() => {
        if (!cancelled) setStatus('error')
      })
    return () => {
      cancelled = true
    }
  }, [kind])

  const report = useMemo(
    () => (data ? channelReport(data.sales, data.costs, data.mlFee) : null),
    [data],
  )

  return (
    <div className="ch">
      <div className="chips" role="group" aria-label="Período">
        {PERIODS.map((p) => (
          <button
            key={p.kind}
            type="button"
            className="chip"
            aria-pressed={kind === p.kind}
            onClick={() => setKind(p.kind)}
          >
            {p.label}
          </button>
        ))}
      </div>

      {status === 'error' && (
        <p className="banner banner--error" role="alert">
          No se pudieron cargar las ventas por canal.
        </p>
      )}
      {status === 'ready' && report && report.rows.length === 0 && (
        <p className="muted">No hay ventas en este período.</p>
      )}

      {report && report.rows.length > 0 && (
        <>
          <p className="ch-total" aria-live="polite">
            <strong>{pesos(report.total.amount)}</strong>
            <span>
              {report.total.count === 1
                ? '1 venta'
                : `${report.total.count} ventas`}
            </span>
          </p>
          <div className="st-card ch-table-wrap">
            <table className="ch-table">
              <thead>
                <tr>
                  <th>Canal</th>
                  <th>Ventas</th>
                  <th>Facturado</th>
                  <th>Ticket</th>
                  <th>Unidades</th>
                  <th>Te queda*</th>
                </tr>
              </thead>
              <tbody>
                {report.rows.map((r) => (
                  <tr key={r.key}>
                    <td>{r.label}</td>
                    <td>{r.count}</td>
                    <td>{pesos(r.amount)}</td>
                    <td>{pesos(Math.round(r.avgTicket))}</td>
                    <td>{r.units}</td>
                    <td>
                      {r.margin == null ? (
                        '—'
                      ) : (
                        <>
                          {pesos(Math.round(r.margin))}
                          <small className="muted">
                            {' '}
                            ({Math.round(r.coverage)}% con costo)
                          </small>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="muted ch-note">
              * Estimado: precio cobrado menos costo de fabricación y, en
              MercadoLibre, la comisión. Solo cuenta lo que tiene el costo
              cargado en la ficha del producto; el envío no está incluido.
            </p>
          </div>

          <div className="ch-top">
            {report.rows.map((r) => (
              <div key={r.key} className="st-card">
                <h2>Más vendidos · {r.label}</h2>
                <ol>
                  {report.top[r.key].map((p) => (
                    <li key={p.description}>
                      <span>{p.description}</span>
                      <strong>
                        {p.units} u. · {pesos(p.amount)}
                      </strong>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
