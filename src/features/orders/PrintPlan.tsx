import { useEffect, useMemo, useRef, useState } from 'react'
import Icon from '@/components/Icon'
import {
  GROUP_LABEL,
  hoursText,
  MACHINE_GROUPS,
  parseHours,
  PRINT_SIZES,
  SIZE_LABEL,
} from '@/features/capacity/capacity'
import {
  assignColor,
  closestFilament,
  draftPlates,
  hoursField,
  plateColors,
  platesHours,
  type PlateColor,
  type PlateDraft,
} from '@/features/capacity/plates'
import {
  isSlicedFile,
  readSlicedFile,
  SLICED_ACCEPT,
  UNREADABLE,
} from '@/features/capacity/slicedFile'
import FilamentPicker, {
  useFilamentLines,
} from '@/features/filaments/FilamentPicker'
import type { FilamentLine } from '@/features/filaments/filaments'
import { Dot } from '@/features/filaments/parts'
import {
  filamentUse,
  grams,
  type PendingPiece,
} from '@/features/filaments/projection'
import { listPendingPieces } from '@/features/filaments/projection.api'
import {
  parseGrams,
  readSettings,
} from '@/features/filaments/projectionSettings'
import { TO_PAINT } from '@/features/production/pieces'
import { filledItems, type OrderDraft } from './orderDraft'
import { publicImageUrl } from './orderImages.api'
import './print-plan.css'

export function PlateThumb({ plate }: { plate: PlateDraft }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!plate.thumbnail) {
      setUrl(plate.thumbnailPath ? publicImageUrl(plate.thumbnailPath) : null)
      return
    }
    const local = URL.createObjectURL(plate.thumbnail)
    setUrl(local)
    return () => URL.revokeObjectURL(local)
  }, [plate.thumbnail, plate.thumbnailPath])
  return url ? (
    <img className="pplan-thumb" src={url} alt="" />
  ) : (
    <span className="pplan-thumb" aria-hidden="true">
      <Icon name="cube" size={20} />
    </span>
  )
}

function findColor(lines: readonly FilamentLine[], id: string | null) {
  for (const line of lines) {
    const color = line.colors.find((c) => c.id === id)
    if (color) return { color, line: `${line.brand} ${line.name}` }
  }
  return null
}

export function ColorRow({
  color,
  lines,
  others,
  onAssign,
}: {
  color: PlateColor
  lines: readonly FilamentLine[]
  others: readonly PendingPiece[] | null
  onAssign: (id: string | null) => void
}) {
  const [picking, setPicking] = useState(false)
  const chosen = findColor(lines, color.filamentId)
  const guess = chosen ? null : closestFilament(lines, color)
  const use = useMemo(
    () =>
      chosen && others
        ? filamentUse(
            lines,
            others,
            chosen.color.id,
            color.pendingGrams,
            parseGrams(readSettings().margin) ?? 0,
          )
        : null,
    [chosen, color.pendingGrams, lines, others],
  )
  return (
    <li>
      <div className="pplan-color">
        <Dot swatch={chosen?.color.swatch ?? color.color} />
        <span className="pplan-color__name">
          <b>
            {chosen ? chosen.color.name : `Color del archivo (${color.type})`}
          </b>
          {chosen && <span className="muted"> · {chosen.line}</span>}
          <small className={use && use.toBuy > 0 ? 'is-short' : 'muted'}>
            Usa {grams(color.pendingGrams)}
            {use &&
              (use.toBuy > 0
                ? ` · no alcanza: comprar ${use.toBuy} ${use.toBuy === 1 ? 'bobina' : 'bobinas'}`
                : ` · hay ${grams(use.freeGrams)} libres`)}
          </small>
        </span>
        {guess && (
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={() => onAssign(guess.id)}
          >
            <Dot swatch={guess.swatch} />
            Usar {guess.name}
          </button>
        )}
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          aria-expanded={picking}
          onClick={() => setPicking((v) => !v)}
        >
          {chosen ? 'Cambiar' : 'Elegir otro'}
        </button>
      </div>
      {picking && (
        <FilamentPicker
          pieceLabel={chosen?.color.name ?? 'del archivo'}
          value={color.filamentId}
          toPaintLabel={TO_PAINT}
          onPick={({ filamentId }) => {
            onAssign(filamentId)
            setPicking(false)
          }}
        />
      )}
    </li>
  )
}

// How much machine the order takes. Everything here is optional: the sliced
// file fills it in, or a size with one tap.
export default function PrintPlan({
  orderId,
  draft,
  plates,
  platesError,
  onDraft,
  onPlates,
  rememberGrams,
  onRememberGrams,
}: {
  orderId: string | null
  draft: OrderDraft
  plates: PlateDraft[]
  platesError: boolean
  onDraft: <K extends keyof OrderDraft>(key: K, value: OrderDraft[K]) => void
  onPlates: (plates: PlateDraft[], fromFile?: boolean) => void
  rememberGrams: boolean
  onRememberGrams: (value: boolean) => void
}) {
  const [error, setError] = useState<string | null>(null)
  const [reading, setReading] = useState(false)
  const [over, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const lines = useFilamentLines()
  const colors = useMemo(() => plateColors(plates), [plates])
  const hasPlates = plates.length > 0
  const [pending, setPending] = useState<PendingPiece[] | null>(null)

  useEffect(() => {
    if (!hasPlates) return
    let alive = true
    listPendingPieces()
      .then((p) => alive && setPending(p))
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [hasPlates])
  const others = useMemo(
    () => pending?.filter((p) => p.orderId !== orderId) ?? null,
    [pending, orderId],
  )

  // While reading, the plates may change: use the latest ones when done.
  const latest = useRef(plates)
  latest.current = plates

  async function read(files: File[]) {
    setError(null)
    setReading(true)
    const added: PlateDraft[] = []
    let failure: string | null = null
    for (const file of files) {
      try {
        added.push(...draftPlates(file.name, await readSlicedFile(file)))
      } catch (err) {
        failure = err instanceof Error ? err.message : UNREADABLE
      }
    }
    setReading(false)
    setError(failure)
    if (added.length) onPlates([...latest.current, ...added], true)
  }

  // Only when the file can't be mixing parts: one product, one color.
  const items = filledItems(draft.items)
  const onePart =
    colors.length === 1 &&
    items.length === 1 &&
    (items[0].parts?.length ?? 0) <= 1
  const fileHours = platesHours(plates)
  const hoursInvalid =
    draft.printHours.trim() !== '' && parseHours(draft.printHours) === null
  const manual =
    fileHours !== null && draft.printHours !== hoursField(fileHours)

  return (
    <div className="pplan">
      <div className="pplan-row">
        <div>
          <span className="field-label">Tamaño de impresión</span>
          <div className="chips" role="group" aria-label="Tamaño de impresión">
            {PRINT_SIZES.map((size) => (
              <button
                key={size}
                type="button"
                className="chip"
                aria-pressed={draft.printSize === size}
                onClick={() =>
                  onDraft('printSize', draft.printSize === size ? null : size)
                }
              >
                {SIZE_LABEL[size]}
              </button>
            ))}
          </div>
        </div>
        <div>
          <span className="field-label">Máquina</span>
          <div className="chips" role="group" aria-label="Máquina">
            {MACHINE_GROUPS.map((group) => (
              <button
                key={group}
                type="button"
                className="chip"
                aria-pressed={draft.machineGroup === group}
                onClick={() => onDraft('machineGroup', group)}
              >
                {GROUP_LABEL[group]}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div
        className={`pplan-drop${over ? ' is-over' : ''}`}
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          const files = [...e.dataTransfer.files]
          if (files.length === 0) return
          if (files.some((f) => !isSlicedFile(f.name))) setError(UNREADABLE)
          else void read(files)
        }}
      >
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          disabled={reading || platesError}
          onClick={() => input.current?.click()}
        >
          <Icon name="upload" size={16} />
          {reading ? 'Leyendo…' : 'Archivo laminado'}
        </button>
        <span className="muted">
          Soltá el 3MF o G-code: completa horas, gramos y colores.
        </span>
        <input
          ref={input}
          type="file"
          hidden
          multiple
          accept={SLICED_ACCEPT}
          aria-label="Archivo laminado"
          onChange={(e) => {
            const files = [...(e.target.files ?? [])]
            e.target.value = ''
            if (files.length) void read(files)
          }}
        />
        <label className="pplan-hours">
          Horas reales
          <input
            className="input"
            inputMode="decimal"
            placeholder="opcional"
            aria-invalid={hoursInvalid}
            value={draft.printHours}
            onChange={(e) => onDraft('printHours', e.target.value)}
          />
        </label>
      </div>
      {error && (
        <p className="omodal__err" role="alert">
          {error}
        </p>
      )}
      {platesError && (
        <p className="omodal__err">No se pudieron leer las placas guardadas.</p>
      )}
      {hoursInvalid && (
        <p className="omodal__err">
          Revisá las horas: así no se guardan. Ej: 12,5
        </p>
      )}
      {manual && (
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          onClick={() => onDraft('printHours', hoursField(fileHours))}
        >
          Usar {hoursText(fileHours)} del archivo
        </button>
      )}

      {hasPlates && (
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
                  {p.doneCopies > 0 && (
                    <small className="muted">
                      {p.doneCopies} de {p.copies} impresas
                    </small>
                  )}
                </span>
                <label className="pplan-copies">
                  Copias
                  <input
                    className="input"
                    type="number"
                    min={Math.max(1, p.doneCopies)}
                    value={p.copies}
                    onChange={(e) => {
                      const copies = Math.max(
                        1,
                        p.doneCopies,
                        Math.floor(Number(e.target.value)) || 1,
                      )
                      onPlates(
                        plates.map((x) =>
                          x.id === p.id ? { ...x, copies } : x,
                        ),
                      )
                    }}
                  />
                </label>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Quitar placa ${p.plateIndex} de ${p.fileName}`}
                  onClick={() => onPlates(plates.filter((x) => x.id !== p.id))}
                >
                  <Icon name="trash" size={18} />
                </button>
              </li>
            ))}
          </ul>
          {colors.length > 0 && (
            <ul className="pplan-colors" aria-label="Filamento que usa">
              {colors.map((c) => (
                <ColorRow
                  key={c.key}
                  color={c}
                  lines={lines ?? []}
                  others={others}
                  onAssign={(id) => onPlates(assignColor(plates, c.key, id))}
                />
              ))}
            </ul>
          )}
          {onePart && (
            <label className="omodal__flex">
              <input
                type="checkbox"
                checked={rememberGrams}
                onChange={(e) => onRememberGrams(e.target.checked)}
              />
              <span>
                <strong>Recordar el peso de este producto</strong>
                <small>
                  Reparte los {grams(colors[0].grams)} entre las unidades, para
                  los próximos pedidos.
                </small>
              </span>
            </label>
          )}
          <label className="omodal__flex">
            <input
              type="checkbox"
              checked={!draft.platesComplete}
              onChange={(e) => onDraft('platesComplete', !e.target.checked)}
            />
            <span>
              <strong>Falta laminar algo</strong>
              <small>Corregí las horas a mano para contar lo que falta.</small>
            </span>
          </label>
        </>
      )}
    </div>
  )
}
