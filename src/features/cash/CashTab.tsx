import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useOperator } from '@/features/operators/operator-context'
import { pesos } from '@/features/sales/sales'
import { periodRange, type PeriodKind } from '@/features/stats/stats'
import {
  PAYMENT_METHOD_LABELS,
  type PaymentMethod,
} from '@/lib/domain-constants'
import CashAccounts from './CashAccounts'
import CashBreakdown from './CashBreakdown'
import CashCountSheet from './CashCountSheet'
import CashOrders from './CashOrders'
import CashOutSheet from './CashOutSheet'
import {
  ACCOUNT_METHODS,
  MOVEMENT_KIND_LABELS,
  accountLabel,
  countChanged,
  differenceTone,
  entryHref,
  filterTimeline,
  formatHour,
  routeLabel,
  timeline,
  type AccountMethod,
  type CashCount,
  type CashEntry,
  type CashExpected,
  type CashMovement,
  type OpenOrder,
} from './cash'
import {
  getAllExpected,
  listCashCounts,
  listCashEntries,
  listCashMovements,
  listLastCounts,
  listOpenOrders,
  voidCashCount,
  voidCashMovement,
} from './cash.api'
import './cash.css'

const PERIODS: { kind: PeriodKind; label: string }[] = [
  { kind: 'today', label: 'Hoy' },
  { kind: 'week', label: 'Semana' },
  { kind: 'custom', label: 'Rango' },
]

function todayIso(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function methodLabel(m: string | null): string {
  return m && m in PAYMENT_METHOD_LABELS
    ? PAYMENT_METHOD_LABELS[m as PaymentMethod]
    : 'Sin medio'
}

interface Data {
  entries: CashEntry[]
  movements: CashMovement[]
  counts: CashCount[]
  expected: Record<AccountMethod, CashExpected>
  last: Record<AccountMethod, CashCount | null>
  openOrders: OpenOrder[]
}

type Sheet = { type: 'count'; method: AccountMethod } | { type: 'out' } | null

// Caja: cuentas con su corte, cobrado por tipo y medio, señas, saldos y movimientos.
export default function CashTab() {
  const { current, isAdmin, byId } = useOperator()
  const [period, setPeriod] = useState<PeriodKind>('today')
  const [custom, setCustom] = useState({ from: todayIso(), to: todayIso() })
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showVoided, setShowVoided] = useState(false)
  const [filter, setFilter] = useState<AccountMethod | 'all'>('all')
  const [sheet, setSheet] = useState<Sheet>(null)

  const range = useMemo(
    () =>
      periodRange(period, new Date(), period === 'custom' ? custom : undefined),
    [period, custom],
  )

  const load = useCallback(() => {
    setError(null)
    Promise.all([
      listCashEntries(range.from, range.to),
      listCashMovements(range.from, range.to),
      listCashCounts(range.from, range.to),
      getAllExpected(),
      listLastCounts(),
      listOpenOrders(),
    ])
      .then(([entries, movements, counts, expected, last, openOrders]) =>
        setData({ entries, movements, counts, expected, last, openOrders }),
      )
      .catch((err) =>
        setError(
          err instanceof Error ? err.message : 'No se pudo cargar la caja.',
        ),
      )
  }, [range])

  useEffect(() => {
    load()
  }, [load])

  const name = (id: string | null) => (id ? (byId(id)?.name ?? null) : null)
  const withDate = period !== 'today'
  const done = () => {
    setSheet(null)
    load()
  }

  return (
    <div className="cash-tab">
      <h2 className="visually-hidden">Caja</h2>
      {error && (
        <p className="banner banner--error" role="alert">
          {error}
        </p>
      )}

      {data ? (
        <CashAccounts
          expected={data.expected}
          last={data.last}
          onCount={(method) => setSheet({ type: 'count', method })}
        />
      ) : (
        !error && <p className="muted">Cargando…</p>
      )}
      <div className="cash-now__actions">
        <button
          type="button"
          className="btn btn--primary"
          onClick={() => setSheet({ type: 'out' })}
        >
          Salida / pasaje
        </button>
      </div>

      <div className="chips" role="group" aria-label="Período de caja">
        {PERIODS.map((p) => (
          <button
            key={p.kind}
            type="button"
            className="chip"
            aria-pressed={period === p.kind}
            onClick={() => setPeriod(p.kind)}
          >
            {p.label}
          </button>
        ))}
      </div>
      {period === 'custom' && (
        <div className="sales-filters">
          <input
            type="date"
            className="input"
            aria-label="Desde"
            value={custom.from}
            onChange={(e) =>
              e.target.value &&
              setCustom((c) => ({ ...c, from: e.target.value }))
            }
          />
          <input
            type="date"
            className="input"
            aria-label="Hasta"
            value={custom.to}
            onChange={(e) =>
              e.target.value && setCustom((c) => ({ ...c, to: e.target.value }))
            }
          />
        </div>
      )}

      {data && (
        <>
          <CashBreakdown entries={data.entries} movements={data.movements} />
          <CashOrders orders={data.openOrders} />

          <div className="chips" role="group" aria-label="Filtrar por medio">
            <button
              type="button"
              className="chip"
              aria-pressed={filter === 'all'}
              onClick={() => setFilter('all')}
            >
              Todos
            </button>
            {ACCOUNT_METHODS.map((m) => (
              <button
                key={m}
                type="button"
                className="chip"
                aria-pressed={filter === m}
                onClick={() => setFilter(m)}
              >
                {accountLabel(m)}
              </button>
            ))}
          </div>

          <label>
            <input
              type="checkbox"
              checked={showVoided}
              onChange={(e) => setShowVoided(e.target.checked)}
            />{' '}
            Mostrar anulados
          </label>

          {data.entries.length + data.movements.length + data.counts.length ===
            0 && <p className="muted">No hubo movimientos en este período.</p>}

          <ul className="cash-list" aria-label="Movimientos">
            {filterTimeline(
              timeline(data.entries, data.movements, data.counts, showVoided),
              filter,
            ).map((row) => {
              if (row.type === 'entry') {
                const e = row.entry
                const href = entryHref(e)
                return (
                  <li key={row.key} className="cash-row">
                    <span className="muted">{formatHour(e.at, withDate)}</span>
                    <span>
                      {href ? <Link to={href}>{e.label}</Link> : e.label}
                    </span>
                    <span className="num">{pesos(e.amount)}</span>
                    <span className="cash-row__meta muted">
                      {[methodLabel(e.method), name(e.operator_id)]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </li>
                )
              }
              if (row.type === 'movement') {
                const m = row.movement
                return (
                  <li
                    key={row.key}
                    className={`cash-row cash-row--out${m.voided_at ? ' cash-row--voided' : ''}`}
                  >
                    <span className="muted">{formatHour(m.at, withDate)}</span>
                    <span>{`${MOVEMENT_KIND_LABELS[m.kind]} · ${m.reason}`}</span>
                    <span className="cash-row__amount num">
                      {m.kind === 'transfer'
                        ? pesos(m.amount)
                        : `−${pesos(m.amount)}`}
                    </span>
                    <span className="cash-row__meta muted">
                      {[
                        routeLabel(m),
                        name(m.operator_id),
                        m.voided_at ? `Anulada: ${m.void_reason}` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                    {isAdmin && !m.voided_at && (
                      <VoidControl
                        onConfirm={(reason) =>
                          voidCashMovement(
                            m.id,
                            current?.id ?? null,
                            reason,
                          ).then(load)
                        }
                      />
                    )}
                  </li>
                )
              }
              const c = row.count
              const tone = differenceTone(c.difference)
              return (
                <li
                  key={row.key}
                  className={`cash-row cash-row--count${c.voided_at ? ' cash-row--voided' : ''}`}
                >
                  <span className="muted">{formatHour(c.at, withDate)}</span>
                  <span>
                    <strong>Corte</strong> · {accountLabel(c.method)} · contado{' '}
                    {pesos(c.counted)} · esperado {pesos(c.expected)}
                  </span>
                  <span className={`cash-diff cash-diff--${tone} num`}>
                    {tone === 'ok'
                      ? 'Justo'
                      : tone === 'short'
                        ? `Faltan ${pesos(-c.difference)}`
                        : `Sobran ${pesos(c.difference)}`}
                  </span>
                  <span className="cash-row__meta muted">
                    {[
                      name(c.operator_id),
                      c.note,
                      countChanged(c)
                        ? 'cambió algo antes de este corte'
                        : null,
                      c.voided_at ? `Anulado: ${c.void_reason}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  {isAdmin && !c.voided_at && (
                    <VoidControl
                      onConfirm={(reason) =>
                        voidCashCount(c.id, current?.id ?? null, reason).then(
                          load,
                        )
                      }
                    />
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}

      <CashCountSheet
        open={sheet?.type === 'count'}
        method={sheet?.type === 'count' ? sheet.method : 'cash'}
        expected={
          sheet?.type === 'count' ? (data?.expected[sheet.method] ?? null) : null
        }
        onClose={() => setSheet(null)}
        onSaved={done}
      />
      <CashOutSheet
        open={sheet?.type === 'out'}
        entries={data?.entries ?? []}
        onClose={() => setSheet(null)}
        onSaved={done}
      />
    </div>
  )
}

// "Anular" → motivo → "Confirmar". Solo admin; la base lo vuelve a verificar.
function VoidControl({
  onConfirm,
}: {
  onConfirm: (reason: string) => Promise<unknown>
}) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  if (!open) {
    return (
      <span className="cash-void">
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          onClick={() => setOpen(true)}
        >
          Anular
        </button>
      </span>
    )
  }
  return (
    <span className="cash-void">
      <input
        className="input"
        aria-label="Motivo de la anulación"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <button
        type="button"
        className="btn btn--sm"
        disabled={!reason.trim()}
        onClick={() =>
          onConfirm(reason.trim()).catch((err) =>
            setError(err instanceof Error ? err.message : 'No se pudo anular.'),
          )
        }
      >
        Confirmar
      </button>
      {error && (
        <span className="banner banner--error" role="alert">
          {error}
        </span>
      )}
    </span>
  )
}
