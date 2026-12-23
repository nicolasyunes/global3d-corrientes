import { useState, type FormEvent } from 'react'
import { useOperator } from '@/features/operators/operator-context'
import {
  parseHours,
  PRINT_SIZES,
  SIZE_LABEL,
  type PrintSize,
  type WorkshopConfig,
} from './capacity'
import { saveWorkshopConfig } from './capacity.api'
import './capacity.css'

const DAYS = [
  [1, 'Lun'],
  [2, 'Mar'],
  [3, 'Mié'],
  [4, 'Jue'],
  [5, 'Vie'],
  [6, 'Sáb'],
  [0, 'Dom'],
] as const

const text = (n: number) => String(n).replace('.', ',')

// Admin only, confirmed with the PIN (the database checks it).
export default function CapacityEditor({
  cfg,
  onClose,
  onSaved,
}: {
  cfg: WorkshopConfig
  onClose: () => void
  onSaved: () => void
}) {
  const { current } = useOperator()
  const [use, setUse] = useState(String(Math.round(cfg.use * 100)))
  const [target, setTarget] = useState(String(Math.round(cfg.target * 100)))
  const [hours, setHours] = useState<Record<PrintSize, string>>({
    chico: text(cfg.hours.chico),
    mediano: text(cfg.hours.mediano),
    grande: text(cfg.hours.grande),
    muy_grande: text(cfg.hours.muy_grande),
  })
  const [from, setFrom] = useState(cfg.openFrom)
  const [to, setTo] = useState(cfg.openTo)
  const [days, setDays] = useState(cfg.openDays)
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const share = (value: string) => {
      const n = Number(value)
      return Number.isInteger(n) && n >= 1 && n <= 100 ? n / 100 : null
    }
    const nextUse = share(use)
    const nextTarget = share(target)
    const parsed = PRINT_SIZES.map((s) => parseHours(hours[s]))
    if (nextUse === null || nextTarget === null)
      return setError('Los porcentajes van de 1 a 100.')
    if (parsed.some((h) => h === null))
      return setError('Revisá las horas de cada tamaño.')
    if (!from || !to || from >= to)
      return setError('El horario tiene que terminar después de empezar.')
    if (days.length === 0) return setError('Elegí al menos un día con gente.')
    if (!current) return
    setBusy(true)
    setError(null)
    try {
      await saveWorkshopConfig(
        {
          use: nextUse,
          target: nextTarget,
          hours: {
            chico: parsed[0]!,
            mediano: parsed[1]!,
            grande: parsed[2]!,
            muy_grande: parsed[3]!,
          },
          openFrom: from,
          openTo: to,
          openDays: days,
        },
        { id: current.id, pin },
      )
      onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="cap-editor" onSubmit={submit} aria-label="Capacidad">
      <fieldset>
        <legend>Horas por tamaño</legend>
        {PRINT_SIZES.map((s) => (
          <label key={s}>
            {SIZE_LABEL[s]}
            <input
              className="input"
              inputMode="decimal"
              value={hours[s]}
              onChange={(e) => setHours({ ...hours, [s]: e.target.value })}
            />
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend>Máquinas</legend>
        <label>
          Uso real (%)
          <input
            className="input"
            inputMode="numeric"
            value={use}
            onChange={(e) => setUse(e.target.value)}
          />
        </label>
        <label>
          Tope para sugerir (%)
          <input
            className="input"
            inputMode="numeric"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
          />
        </label>
      </fieldset>
      <fieldset>
        <legend>Horario con gente</legend>
        <label>
          Desde
          <input
            className="input"
            type="time"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label>
          Hasta
          <input
            className="input"
            type="time"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
        <div className="chips" role="group" aria-label="Días con gente">
          {DAYS.map(([day, label]) => (
            <button
              key={day}
              type="button"
              className="chip"
              aria-pressed={days.includes(day)}
              onClick={() =>
                setDays(
                  days.includes(day)
                    ? days.filter((d) => d !== day)
                    : [...days, day],
                )
              }
            >
              {label}
            </button>
          ))}
        </div>
      </fieldset>
      {error && (
        <p className="banner banner--error" role="alert">
          {error}
        </p>
      )}
      <div className="cap-editor__foot">
        <label>
          Tu PIN
          <input
            className="input"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          />
        </label>
        <button type="button" className="btn btn--ghost" onClick={onClose}>
          Cancelar
        </button>
        <button
          type="submit"
          className="btn btn--primary"
          disabled={busy || pin.length !== 4}
        >
          {busy ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
    </form>
  )
}
