import { useRef, useState } from 'react'
import Icon from '@/components/Icon'
import { hoursText } from '@/features/capacity/capacity'
import {
  assignColor,
  draftPlates,
  plateColors,
} from '@/features/capacity/plates'
import type { ProductPlate } from '@/features/capacity/productPlates'
import {
  readSlicedFile,
  SLICED_ACCEPT,
  UNREADABLE,
} from '@/features/capacity/slicedFile'
import { useFilamentLines } from '@/features/filaments/FilamentPicker'
import { grams } from '@/features/filaments/projection'
import { ColorRow, PlateThumb } from '@/features/orders/PrintPlan'

// The sliced file of a catalog product: loaded once, copied to every order.
export default function ProductPlates({
  plates,
  onChange,
}: {
  plates: ProductPlate[]
  onChange: (plates: ProductPlate[]) => void
}) {
  const [error, setError] = useState<string | null>(null)
  const [reading, setReading] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const lines = useFilamentLines()
  // While reading, the plates may change: use the latest ones when done.
  const latest = useRef(plates)
  latest.current = plates

  async function read(files: File[]) {
    setError(null)
    setReading(true)
    const added: ProductPlate[] = []
    for (const file of files) {
      try {
        const drafts = draftPlates(file.name, await readSlicedFile(file))
        added.push(...drafts.map((p) => ({ ...p, units: 1 })))
      } catch (err) {
        setError(err instanceof Error ? err.message : UNREADABLE)
      }
    }
    setReading(false)
    if (added.length) onChange([...latest.current, ...added])
  }

  // Unchanged plates keep their identity, so saving skips them.
  function assign(key: string, id: string | null) {
    const next = assignColor(plates, key, id) as ProductPlate[]
    onChange(
      next.map((p, i) =>
        p.filaments.every(
          (f, j) =>
            f.filament_color_id === plates[i].filaments[j].filament_color_id,
        )
          ? plates[i]
          : p,
      ),
    )
  }

  return (
    <div className="pplan">
      <button
        type="button"
        className="btn btn--ghost btn--sm"
        disabled={reading}
        onClick={() => input.current?.click()}
      >
        <Icon name="upload" size={16} />
        {reading ? 'Leyendo…' : 'Subir 3MF o G-code'}
      </button>
      <input
        ref={input}
        type="file"
        hidden
        multiple
        accept={SLICED_ACCEPT}
        aria-label="Archivo laminado del producto"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])]
          e.target.value = ''
          if (files.length) void read(files)
        }}
      />
      {error && (
        <p className="pform__err" role="alert">
          {error}
        </p>
      )}
      {plates.length > 0 && (
        <>
          <ul className="pplan-plates">
            {plates.map((p) => (
              <li key={p.id}>
                <PlateThumb plate={p} />
                <span className="pplan-plate">
                  <b>Placa {p.plateIndex}</b>
                  <small className="muted">
                    {hoursText(p.seconds / 3600)} · {grams(p.grams)} ·{' '}
                    {p.fileName}
                  </small>
                </span>
                <label className="pplan-copies">
                  Unidades
                  <input
                    className="input"
                    type="number"
                    min={1}
                    value={p.units}
                    onChange={(e) => {
                      const units = Math.max(
                        1,
                        Math.floor(Number(e.target.value)) || 1,
                      )
                      onChange(
                        plates.map((x) =>
                          x.id === p.id ? { ...x, units } : x,
                        ),
                      )
                    }}
                  />
                </label>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Quitar placa ${p.plateIndex} de ${p.fileName}`}
                  onClick={() => onChange(plates.filter((x) => x.id !== p.id))}
                >
                  <Icon name="trash" size={18} />
                </button>
              </li>
            ))}
          </ul>
          <ul className="pplan-colors" aria-label="Filamento que usa">
            {plateColors(plates).map((c) => (
              <ColorRow
                key={c.key}
                color={c}
                lines={lines ?? []}
                others={null}
                onAssign={(id) => assign(c.key, id)}
              />
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
