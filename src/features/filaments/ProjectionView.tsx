import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from 'react'
import { Link } from 'react-router-dom'
import Icon from '@/components/Icon'
import { addDaysISO } from '@/features/orders/list'
import { toISODate } from '@/features/orders/validation'
import { colorTotal, type FilamentLine } from './filaments'
import { Dot } from './parts'
import {
  grams,
  gramsWithMargin,
  incompleteOrders,
  project,
  shoppingList,
  shortDate,
  type Demand,
  type PendingPiece,
  type WeightGroup,
} from './projection'
import {
  assignFilament,
  listOrdersWithoutPieces,
  listPendingPieces,
  setOpenFilament,
  setPieceGrams,
  type UncountedOrder,
} from './projection.api'
import {
  parseGrams,
  readSettings,
  saveSettings,
  type ProjectionSettings,
} from './projectionSettings'
import './projection.css'

// A small "number + Guardar" form. Keeps what is typed until the saved value
// changes.
function GramsForm({
  value,
  label,
  placeholder,
  onSave,
}: {
  value: number | null
  label: string
  placeholder: string
  onSave: (next: number | null) => Promise<void>
}) {
  const saved = value == null ? '' : String(value).replace('.', ',')
  const [text, setText] = useState(saved)
  const [busy, setBusy] = useState(false)
  useEffect(() => setText(saved), [saved])
  const next = parseGrams(text)
  const invalid = text.trim() !== '' && next === null

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (invalid || text === saved) return
    setBusy(true)
    try {
      await onSave(next)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="pj-grams" onSubmit={submit}>
      <input
        aria-label={label}
        aria-invalid={invalid}
        inputMode="decimal"
        placeholder={placeholder}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <span aria-hidden="true">g</span>
      <button
        type="submit"
        className="fl-btn fl-btn--sm"
        disabled={busy || invalid || text === saved}
      >
        Guardar
      </button>
    </form>
  )
}

const STATUS_TEXT: Record<Demand['status'], (d: Demand) => string> = {
  buy: (d) => `Comprar ${d.toBuy} ${d.toBuy === 1 ? 'bobina' : 'bobinas'}`,
  unknown: () => 'Falta el peso',
  tight: () => 'Alcanza justo',
  ok: () => 'Alcanza',
  other: (d) =>
    d.kind === 'paint'
      ? 'Cualquier claro'
      : d.kind === 'unassigned'
        ? 'Elegir filamento'
        : 'Elegir color',
}

function have(d: Demand): string {
  const parts = [`${d.spools} ${d.spools === 1 ? 'bobina' : 'bobinas'}`]
  if (d.openGrams > 0) parts.push(`${grams(d.openGrams)} abiertos`)
  return parts.join(' + ')
}

function need(d: Demand): string {
  if (d.needGrams === 0)
    return `${d.units} ${d.units === 1 ? 'pieza' : 'piezas'} sin peso`
  const extra = d.unknownUnits > 0 ? ` + ${d.unknownUnits} sin peso` : ''
  return `${grams(d.needGrams)}${extra}`
}

export default function ProjectionView({
  lines,
  operatorId,
  reloadKey,
  onStockChanged,
  onNotice,
}: {
  lines: FilamentLine[]
  operatorId: string | null
  reloadKey: number
  onStockChanged: () => void
  onNotice: (text: string) => void
}) {
  const [pieces, setPieces] = useState<PendingPiece[] | null>(null)
  const [uncounted, setUncounted] = useState<UncountedOrder[]>([])
  const [error, setError] = useState<string | null>(null)
  const [settings, setSettings] = useState<ProjectionSettings>(readSettings)
  const [open, setOpen] = useState<string | null>(null)
  const [list, setList] = useState<string | null>(null)
  const [weightsOpen, setWeightsOpen] = useState(true)

  const load = useCallback(async () => {
    try {
      const [p, u] = await Promise.all([
        listPendingPieces(),
        listOrdersWithoutPieces(),
      ])
      setPieces(p)
      setUncounted(u)
      setError(null)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudieron leer los pedidos.',
      )
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load, reloadKey])

  function change(patch: Partial<ProjectionSettings>) {
    const next = { ...settings, ...patch }
    setSettings(next)
    setList(null)
    saveSettings(next)
  }

  const marginPct = parseGrams(settings.margin) ?? 0
  const until = settings.days
    ? addDaysISO(toISODate(new Date()), Number(settings.days))
    : null
  const projection = useMemo(
    () =>
      project(lines, pieces ?? [], {
        marginPct,
        includeWaiting: settings.waiting,
        until,
      }),
    [lines, pieces, marginPct, settings.waiting, until],
  )
  const incomplete = useMemo(
    () =>
      incompleteOrders((pieces ?? []).filter((p) => !until || p.due <= until)),
    [pieces, until],
  )

  // Every part still without weight, once each, whatever its color.
  const missing = useMemo(() => {
    const byKey = new Map<string, WeightGroup>()
    for (const d of projection.demands)
      for (const w of d.weights) {
        if (!w.missing) continue
        const seen = byKey.get(w.key)
        if (seen) seen.units += w.units
        else byKey.set(w.key, { ...w })
      }
    return [...byKey.values()].sort((a, b) => b.units - a.units)
  }, [projection])

  async function run(work: () => Promise<void>) {
    try {
      await work()
      setError(null)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudo guardar.'
      setError(message)
      // The banner is at the top; the field being saved may be far below.
      onNotice(message)
    }
  }

  const saveWeight = (w: WeightGroup) => (value: number | null) =>
    run(async () => {
      const n = await setPieceGrams(w.taskId, value || null, operatorId)
      onNotice(
        `Peso de ${w.label} guardado (${n} ${n === 1 ? 'pieza' : 'piezas'})`,
      )
      await load()
    })

  const saveOpen = (colorId: string) => (value: number | null) =>
    run(async () => {
      await setOpenFilament(colorId, Math.round(value ?? 0), operatorId)
      onNotice('Bobina abierta actualizada')
      onStockChanged()
    })

  // Changes the color of several orders at once, so it asks first.
  async function assign(d: Demand, colorId: string, name: string) {
    const what =
      d.pieces.length === 1 ? 'la pieza' : `las ${d.pieces.length} piezas`
    if (!window.confirm(`¿Pasar ${what} "${d.name}" a ${name}?`)) return
    await run(async () => {
      await assignFilament(
        d.pieces.map((p) => p.id),
        colorId,
        name,
        operatorId,
      )
      onNotice(`Las piezas "${d.name}" pasaron a ${name}`)
      setOpen(null)
      await load()
    })
  }

  async function copy() {
    const text = shoppingList(projection)
    try {
      await navigator.clipboard.writeText(text)
      onNotice('Lista de compra copiada')
      setList(null)
    } catch {
      setList(text)
    }
  }

  if (pieces === null)
    return error ? (
      <p className="fl-error" role="alert">
        {error}
      </p>
    ) : (
      <p className="fl-quiet">Calculando según los pedidos…</p>
    )

  return (
    <div className="pj">
      {error && (
        <p className="fl-error" role="alert">
          {error}
        </p>
      )}

      <div className="fl-kpis">
        <div className="fl-kpi is-out">
          <span>Bobinas a comprar</span>
          <span className="fl-mono">{projection.spoolsToBuy}</span>
        </div>
        <div className="fl-kpi is-out">
          <span>Colores que faltan</span>
          <span className="fl-mono">{projection.colorsToBuy}</span>
        </div>
        <div className="fl-kpi">
          <span>Para terminar lo cargado</span>
          <span className="fl-mono">{grams(projection.needGrams)}</span>
        </div>
        <div className="fl-kpi is-low">
          <span>Unidades sin peso</span>
          <span className="fl-mono">
            {projection.unknownUnits} de {projection.units}
          </span>
        </div>
      </div>

      <div className="fl-bar">
        <div className="fl-seg" role="group" aria-label="Entregas">
          {(
            [
              ['7', '7 días'],
              ['14', '14 días'],
              ['', 'Todo'],
            ] as const
          ).map(([days, label]) => (
            <button
              key={label}
              type="button"
              aria-pressed={settings.days === days}
              onClick={() => change({ days })}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="pj-margin">
          Margen por fallas
          <input
            inputMode="numeric"
            value={settings.margin}
            onChange={(e) => change({ margin: e.target.value })}
          />
          %
        </label>
        <label className="fl-check">
          <input
            type="checkbox"
            checked={settings.waiting}
            onChange={(e) => change({ waiting: e.target.checked })}
          />
          Sumar pedidos en espera
          {!settings.waiting && projection.waitingUnits > 0
            ? ` (${projection.waitingUnits} u.)`
            : ''}
        </label>
        <button
          type="button"
          className="fl-btn fl-btn--primary fl-bar__view"
          disabled={projection.spoolsToBuy === 0}
          onClick={copy}
        >
          <Icon name="cart" size={16} />
          Copiar lista de compra
        </button>
      </div>
      {list && (
        <textarea
          className="pj-list"
          aria-label="Lista de compra"
          readOnly
          rows={list.split('\n').length}
          value={list}
          onFocus={(e) => e.target.select()}
        />
      )}

      {uncounted.length > 0 && (
        <div className="pj-note">
          <strong>
            {uncounted.length === 1
              ? 'Hay 1 pedido sin piezas cargadas'
              : `Hay ${uncounted.length} pedidos sin piezas cargadas`}
          </strong>
          <span>No entran en la cuenta:</span>
          <ul>
            {uncounted.map((o) => (
              <li key={o.id}>
                <Link to={`/admin/orders/${o.id}`}>
                  {o.customer} · {o.title}
                </Link>{' '}
                ({shortDate(o.due)})
              </li>
            ))}
          </ul>
        </div>
      )}

      {incomplete.length > 0 && (
        <details className="pj-card">
          <summary>
            <strong>Previsión incompleta ({incomplete.length})</strong>
            <span>
              Pedidos que van a usar más filamento del que figura en el total.
            </span>
          </summary>
          <ul className="pj-rows">
            {incomplete.map((o) => (
              <li key={o.id}>
                <Link to={`/admin/orders/${o.id}`}>{o.customer}</Link>
                <span className="pj-quiet">{shortDate(o.due)}</span>
                <span className="pj-quiet">
                  {o.reason === 'partial' ? 'falta laminar' : 'sin peso'}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {missing.length > 0 && (
        <details
          className="pj-card"
          open={weightsOpen}
          onToggle={(e) => setWeightsOpen(e.currentTarget.open)}
        >
          <summary>
            <strong>Faltan pesos ({missing.length})</strong>
            <span>
              Gramos de una unidad. Se carga una sola vez: queda guardado para
              los próximos pedidos.
            </span>
          </summary>
          <ul className="pj-rows">
            {missing.map((w) => (
              <li key={w.key}>
                <span>
                  <b>{w.label}</b>
                  {w.item && w.item !== w.label ? ` · ${w.item}` : ''}
                </span>
                <span className="pj-quiet">{w.units} u.</span>
                <GramsForm
                  value={null}
                  label={`Gramos de ${w.label}${w.item ? ` de ${w.item}` : ''}`}
                  placeholder="peso"
                  onSave={saveWeight(w)}
                />
              </li>
            ))}
          </ul>
        </details>
      )}

      {projection.demands.length === 0 ? (
        <p className="fl-empty">No hay piezas pendientes de imprimir.</p>
      ) : (
        <ul className="pj-demands">
          {projection.demands.map((d) => (
            <li key={d.key} className="pj-card" data-status={d.status}>
              <button
                type="button"
                className="pj-head"
                aria-expanded={open === d.key}
                onClick={() => setOpen(open === d.key ? null : d.key)}
              >
                <Dot swatch={d.swatch ?? '#d8d2ca'} className="pj-dot" />
                <span className="pj-name">
                  <strong>{d.name}</strong>
                  {d.kind === 'color' && d.material !== 'PLA' && (
                    <span className="pj-quiet"> · {d.material}</span>
                  )}
                  <span className="pj-quiet pj-sub">
                    Necesitás {need(d)}
                    {d.kind === 'color' &&
                      ` · Tenés ${d.inCatalog ? have(d) : '— (no está en el stock)'}`}
                  </span>
                </span>
                <span className="pj-badge">
                  {STATUS_TEXT[d.status](d)}
                  {d.runsOut && <small>para el {shortDate(d.runsOut)}</small>}
                </span>
              </button>
              {d.kind === 'color' && d.needGrams > 0 && (
                <div
                  className="pj-bar"
                  role="img"
                  aria-label={`Hay ${grams(d.availableGrams)} de ${grams(d.needGrams)}`}
                >
                  <span
                    style={{
                      width: `${Math.min(100, (d.availableGrams / d.needGrams) * 100)}%`,
                    }}
                  />
                </div>
              )}

              {open === d.key && (
                <div className="pj-body">
                  {d.similar.length > 0 && (
                    <section>
                      <h3>¿Es alguno de estos?</h3>
                      <div className="pj-similar">
                        {d.similar.map((s) => (
                          <button
                            key={s.colorId}
                            type="button"
                            className="fl-btn fl-btn--sm"
                            onClick={() => void assign(d, s.colorId, s.name)}
                          >
                            <Dot swatch={s.swatch} />
                            Usar {s.name} · {s.line} ({s.spools} bob.)
                          </button>
                        ))}
                      </div>
                    </section>
                  )}
                  <section>
                    <h3>Pedidos</h3>
                    <ul className="pj-rows">
                      {d.pieces.map((p) => (
                        <li key={p.id}>
                          <span>
                            <Link to={`/admin/orders/${p.orderId}`}>
                              {p.customer}
                            </Link>{' '}
                            · {p.label}
                            {p.item && p.item !== p.label ? ` · ${p.item}` : ''}
                            {p.urgent && <em className="pj-urgent">Urgente</em>}
                            {p.waiting && <em>En espera</em>}
                          </span>
                          <span className="pj-quiet">
                            {p.units} {p.plate ? 'cop.' : 'u.'} ·{' '}
                            {shortDate(p.due)}
                          </span>
                          <span className="fl-mono">
                            {p.grams == null
                              ? 'sin peso'
                              : grams(
                                  gramsWithMargin(p.units, p.grams, marginPct),
                                )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </section>
                  {d.weights.length > 0 && (
                    <section>
                      <h3>Peso por unidad</h3>
                      <ul className="pj-rows">
                        {d.weights.map((w) => (
                          <li key={w.key}>
                            <span>
                              {w.label}
                              {w.item && w.item !== w.label
                                ? ` · ${w.item}`
                                : ''}
                            </span>
                            <span className="pj-quiet">{w.units} u.</span>
                            <GramsForm
                              value={w.grams}
                              label={`Peso de ${w.label} en ${d.name}`}
                              placeholder={w.missing ? 'peso' : 'varios'}
                              onSave={saveWeight(w)}
                            />
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}
                  {d.stock.length > 0 && (
                    <section>
                      <h3>En el taller</h3>
                      <ul className="pj-rows">
                        {d.stock.map((s) => (
                          <li key={s.colorId}>
                            <span>
                              <Dot swatch={s.swatch} /> {s.line}
                            </span>
                            <span className="pj-quiet">
                              {s.spools} {s.spools === 1 ? 'entera' : 'enteras'}
                            </span>
                            <GramsForm
                              value={s.openGrams}
                              label={`Gramos abiertos de ${s.name} ${s.line}`}
                              placeholder="abierta"
                              onSave={saveOpen(s.colorId)}
                            />
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <OpenSpools lines={lines} saveOpen={saveOpen} />
    </div>
  )
}

// What is left in the spools already on the printers or half used.
function OpenSpools({
  lines,
  saveOpen,
}: {
  lines: FilamentLine[]
  saveOpen: (colorId: string) => (value: number | null) => Promise<void>
}) {
  const [adding, setAdding] = useState('')
  const all = lines.flatMap((line) =>
    line.colors.map((color) => ({
      color,
      label: `${color.name} · ${line.brand} ${line.name}`,
    })),
  )
  const opened = all
    .filter((c) => (c.color.open_grams ?? 0) > 0)
    .sort((a, b) => a.label.localeCompare(b.label, 'es'))
  const added = all.find((c) => c.color.id === adding)

  return (
    <details className="pj-card">
      <summary>
        <strong>Bobinas abiertas ({opened.length})</strong>
        <span>
          Se suman al pasar una bobina a producción y se descuentan al marcar
          piezas impresas. Si no coincide, pesala y corregí acá.
        </span>
      </summary>
      <ul className="pj-rows">
        {opened.map(({ color, label }) => (
          <li key={color.id}>
            <span>
              <Dot swatch={color.swatch} /> {label}
            </span>
            <span className="pj-quiet">{colorTotal(color)} en el estante</span>
            <GramsForm
              value={color.open_grams}
              label={`Gramos abiertos de ${label}`}
              placeholder="abierta"
              onSave={saveOpen(color.id)}
            />
          </li>
        ))}
      </ul>
      <div className="pj-add">
        <select
          aria-label="Anotar otra bobina abierta"
          value={adding}
          onChange={(e) => setAdding(e.target.value)}
        >
          <option value="">Anotar otra bobina abierta…</option>
          {all
            .filter((c) => !((c.color.open_grams ?? 0) > 0))
            .sort((a, b) => a.label.localeCompare(b.label, 'es'))
            .map(({ color, label }) => (
              <option key={color.id} value={color.id}>
                {label}
              </option>
            ))}
        </select>
        {added && (
          <GramsForm
            key={added.color.id}
            value={null}
            label={`Gramos que quedan de ${added.label}`}
            placeholder="quedan"
            onSave={async (v) => {
              await saveOpen(added.color.id)(v)
              setAdding('')
            }}
          />
        )}
      </div>
    </details>
  )
}
