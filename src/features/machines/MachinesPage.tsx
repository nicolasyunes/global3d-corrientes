import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useToast } from '@/components/useToast'
import { GROUP_LABEL, MACHINE_GROUPS } from '@/features/capacity/capacity'
import { colorTotal, type FilamentLine } from '@/features/filaments/filaments'
import { listLines } from '@/features/filaments/filaments.api'
import { SPOOL_GRAMS } from '@/features/filaments/projection'
import { useOperator } from '@/features/operators/operator-context'
import MachineCard, { type ColorInfo } from './MachineCard'
import {
  finishJob,
  jobFilaments,
  loadLive,
  loadMachines,
  startJob,
  updatePrinter,
  type JobResult,
  type LiveRow,
  type MachinesData,
  type PrintJobRow,
  type StartJob,
} from './machines.api'
import {
  autoMode,
  buildJobs,
  measuredUse,
  nextLoaded,
  planMachines,
  withoutFilament,
  type Mode,
  type Option,
} from './recommend'
import './machines.css'

const REFRESH_MS = 60_000
const LIVE_MS = 10_000
const STOCK_SHOWN = 8
const DONE_TEXT: Record<JobResult, string> = {
  ok: 'Listo: anotado como impreso',
  failed: 'Anotado como falla: vuelve a la cola',
  cancelled: 'Quitado de la máquina',
}

// "Máquinas": what each printer is doing and what to put in the free ones.
export default function MachinesPage() {
  const { current } = useOperator()
  const operatorId = current?.id ?? null
  const [data, setData] = useState<MachinesData | null>(null)
  const [lines, setLines] = useState<FilamentLine[]>([])
  const [now, setNow] = useState(() => new Date())
  const [live, setLive] = useState(() => new Map<string, LiveRow>())
  // null = decided by the clock
  const [chosenMode, setChosenMode] = useState<Mode | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [toast, showToast] = useToast()

  const load = useCallback(async () => {
    const [d, l] = await Promise.all([loadMachines(), listLines()])
    setData(d)
    setLines(l)
    setNow(new Date())
  }, [])

  useEffect(() => {
    const refresh = () =>
      load()
        .then(() => setError(null))
        .catch((err) =>
          setError(
            err instanceof Error
              ? err.message
              : 'No se pudieron cargar las máquinas.',
          ),
        )
    void refresh()
    const timer = setInterval(() => void refresh(), REFRESH_MS)
    return () => clearInterval(timer)
  }, [load])

  useEffect(() => {
    const refresh = () =>
      loadLive()
        .then(setLive)
        .catch(() => {})
    void refresh()
    const timer = setInterval(() => void refresh(), LIVE_MS)
    return () => clearInterval(timer)
  }, [])

  const colors = useMemo(() => {
    const out = new Map<string, ColorInfo>()
    for (const line of lines)
      for (const c of line.colors)
        out.set(c.id, { name: c.name, swatch: c.swatch })
    return out
  }, [lines])

  const running = useMemo(
    () => (data?.jobs ?? []).filter((j) => j.ended_at === null),
    [data],
  )
  // What the running jobs are using is still in the count: set it aside.
  const stock = useMemo(() => {
    const out = new Map<string, number>()
    for (const line of lines)
      for (const c of line.colors)
        out.set(
          c.id,
          colorTotal(c) * SPOOL_GRAMS + Math.max(0, c.open_grams ?? 0),
        )
    for (const job of running)
      for (const f of jobFilaments(job))
        if (f.id && out.has(f.id)) out.set(f.id, out.get(f.id)! - f.grams)
    return out
  }, [lines, running])

  const mode = chosenMode ?? (data ? autoMode(now, data.cfg) : 'now')
  const jobs = useMemo(
    () =>
      data
        ? buildJobs(
            data.orders,
            data.progress,
            data.plates,
            data.products,
            running.map((j) => ({
              orderId: j.order_id,
              plateId: j.plate_id,
              productId: j.product_id,
              filaments: jobFilaments(j),
            })),
            data.cfg,
          )
        : [],
    [data, running],
  )
  const busyIds = useMemo(
    () => new Set(running.map((j) => j.printer_id)),
    [running],
  )
  const plan = useMemo(
    () =>
      data
        ? planMachines(
            data.printers.filter((p) => p.active && !busyIds.has(p.id)),
            jobs,
            { now, mode, cfg: data.cfg, stock },
          )
        : new Map<string, Option[]>(),
    [data, jobs, now, mode, stock, busyIds],
  )

  async function run(work: () => Promise<void>, done?: string) {
    setBusy(true)
    setError(null)
    try {
      await work()
      if (done) showToast(done)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar.')
    }
    try {
      await load()
    } catch {
      // The next refresh tries again.
    } finally {
      setBusy(false)
    }
  }

  function start(job: StartJob, option?: Option) {
    void run(async () => {
      await startJob(job, operatorId)
      const printer = data?.printers.find((p) => p.id === job.printerId)
      if (!printer || !option) return
      const loaded = nextLoaded(printer, option.job.filaments)
      if (loaded.join() !== printer.loaded.join())
        await updatePrinter(printer.id, { loaded })
    }, 'En marcha')
  }

  function finish(job: PrintJobRow, result: JobResult) {
    void run(() => finishJob(job.id, result, operatorId), DONE_TEXT[result])
  }

  const short = withoutFilament(jobs, stock)
  const free = data
    ? data.printers.filter((p) => p.active && !busyIds.has(p.id)).length
    : 0
  const usage = data
    ? MACHINE_GROUPS.map((group) => ({
        group,
        use: measuredUse(
          data.jobs.map((j) => ({
            group:
              data.printers.find((p) => p.id === j.printer_id)?.group ??
              'multicolor',
            startedAt: j.started_at,
            expectedEnd: j.expected_end,
            endedAt: j.ended_at,
          })),
          group,
          data.cfg.machines[group],
          now,
        ),
      })).filter((u) => u.use !== null)
    : []

  return (
    <main className="mq">
      <header className="page-head">
        <div className="page-head__main">
          <p className="eyebrow">Taller</p>
          <h1 className="page-title">Máquinas</h1>
          {data && (
            <p className="page-sub">
              {running.length} imprimiendo ·{' '}
              {free === 1 ? '1 libre' : `${free} libres`}
            </p>
          )}
        </div>
        <div className="page-head__actions">
          <div className="segmented" role="group" aria-label="Qué poner">
            <button
              type="button"
              aria-pressed={mode === 'now'}
              onClick={() => setChosenMode('now')}
            >
              Poner ahora
            </button>
            <button
              type="button"
              aria-pressed={mode === 'night'}
              onClick={() => setChosenMode('night')}
            >
              Dejar de noche
            </button>
          </div>
        </div>
      </header>

      {error && (
        <p className="banner banner--error" role="alert">
          {error}
        </p>
      )}
      {!data && !error && <p className="muted">Cargando…</p>}

      {short.length > 0 && (
        <details className="mq-note">
          <summary>
            {short.length === 1
              ? '1 trabajo sin filamento suficiente'
              : `${short.length} trabajos sin filamento suficiente`}
          </summary>
          <ul>
            {short.map((j) => (
              <li key={j.key}>
                {j.orderId ? (
                  <Link to={`/admin/orders/${j.orderId}`}>{j.label}</Link>
                ) : (
                  j.label
                )}{' '}
                · {j.detail}
              </li>
            ))}
          </ul>
          <Link to="/admin/filamentos?vista=proyeccion">Ver proyección</Link>
        </details>
      )}

      {data && (
        <>
          <div className="mq-grid">
            {data.printers.map((p) => (
              <MachineCard
                key={p.id}
                printer={p}
                live={live.get(p.id)}
                job={running.find((j) => j.printer_id === p.id)}
                options={plan.get(p.id) ?? []}
                products={data.products}
                colors={colors}
                now={now}
                busy={busy}
                onStart={start}
                onFinish={finish}
                onLoaded={(loaded) =>
                  void run(() => updatePrinter(p.id, { loaded }))
                }
                onActive={(active) =>
                  void run(() => updatePrinter(p.id, { active }))
                }
              />
            ))}
          </div>

          {data.products.length > 0 && (
            <section className="mq-note" aria-label="Relleno para el local">
              <h2>Se venden y no hay stock</h2>
              <p className="muted">
                Se ofrecen solos cuando no hay pedidos que apuren. Los que nunca
                se imprimieron desde acá se cargan la primera vez con “Poner
                otra cosa”.
              </p>
              <ul>
                {data.products.slice(0, STOCK_SHOWN).map((p) => (
                  <li key={p.id}>
                    <strong>{p.name}</strong>
                    <span className="muted">
                      {' '}
                      · {p.sold} en 60 días
                      {!p.last && ' · falta saber cuánto tarda'}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="mq-note" aria-label="Uso de las máquinas">
            <h2>¿Alcanzan las máquinas?</h2>
            {usage.length === 0 ? (
              <p className="muted">
                Se mide con los trabajos que marques acá. Hacen falta al menos 3
                días de uso.
              </p>
            ) : (
              <ul>
                {usage.map(({ group, use }) => (
                  <li key={group}>
                    <strong>{GROUP_LABEL[group]}</strong>: imprimieron el{' '}
                    {Math.round(use!.share * 100)}% del tiempo en los últimos{' '}
                    {use!.days} días (la cuenta de plazos usa{' '}
                    {Math.round(data.cfg.use * 100)}%).
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
      {toast}
    </main>
  )
}
