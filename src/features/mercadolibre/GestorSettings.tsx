import { useCallback, useEffect, useState } from 'react'
import {
  DEFAULT_CONFIG,
  loadGestorConfig,
  saveGestorConfig,
  type GestorConfig,
} from './ml.api'

const num = (v: string) => (v.trim() === '' ? 0 : Number(v))

// Ajustes del gestor de MercadoLibre: actualización automática (apagada hasta
// que el dueño apruebe), caja por defecto para publicar y alerta de stock bajo.
export default function GestorSettings({
  isAdmin,
  notify,
}: {
  isAdmin: boolean
  notify: (text: string) => void
}) {
  const [saved, setSaved] = useState<GestorConfig>(DEFAULT_CONFIG)
  const [cfg, setCfg] = useState<GestorConfig>(DEFAULT_CONFIG)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [saving, setSaving] = useState(false)

  const load = useCallback(() => {
    setStatus('loading')
    loadGestorConfig()
      .then((c) => {
        setSaved(c)
        setCfg(c)
        setStatus('ready')
      })
      .catch(() => setStatus('error'))
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const dirty = JSON.stringify(saved) !== JSON.stringify(cfg)

  function patch<K extends keyof GestorConfig>(
    key: K,
    change: Partial<GestorConfig[K]>,
  ) {
    setCfg((c) => ({ ...c, [key]: { ...c[key], ...change } }))
  }

  async function save() {
    setSaving(true)
    try {
      for (const key of Object.keys(cfg) as (keyof GestorConfig)[])
        if (JSON.stringify(cfg[key]) !== JSON.stringify(saved[key]))
          await saveGestorConfig(key, cfg[key] as never)
      notify('Ajustes guardados')
      load()
    } catch (e) {
      notify(e instanceof Error ? e.message : 'No se pudo guardar')
    } finally {
      setSaving(false)
    }
  }

  if (status === 'error')
    return (
      <p className="banner banner--error" role="alert">
        No se pudieron cargar los ajustes del gestor.{' '}
        <button type="button" className="btn btn--ghost btn--sm" onClick={load}>
          Reintentar
        </button>
      </p>
    )

  return (
    <div className="card ml-settings">
      <h2 className="card__title">Ajustes del gestor</h2>
      <fieldset disabled={!isAdmin || status === 'loading'}>
        <legend>Actualizar MercadoLibre automáticamente</legend>
        <p className="muted ml-note">
          Apagado: MercadoLibre solo se modifica cuando lo aprobás (pedíselo al
          director). El tilde “vender en ML” de cada producto se aplica siempre.
          Aunque esté apagado, las diferencias quedan a la vista en
          Publicaciones.
        </p>
        <label className="ml-check">
          <input
            type="checkbox"
            checked={cfg.ml_auto.stock}
            onChange={(e) => patch('ml_auto', { stock: e.target.checked })}
          />
          Stock y plazo de fabricación (cuando cambia el stock en el admin)
        </label>
        <label className="ml-check">
          <input
            type="checkbox"
            checked={cfg.ml_auto.precio}
            onChange={(e) => patch('ml_auto', { precio: e.target.checked })}
          />
          Precio (cuando cambia el precio o la regla)
        </label>
      </fieldset>

      <fieldset disabled={!isAdmin || status === 'loading'}>
        <legend>Paquete por defecto en ML</legend>
        <p className="muted ml-note">
          Lo usa el gestor al publicar si no puede estimar el paquete del
          producto. El peso es una estimación: ajustalo.
        </p>
        <div className="ml-settings__row">
          {(
            [
              ['largo', 'Largo (cm)'],
              ['ancho', 'Ancho (cm)'],
              ['alto', 'Alto (cm)'],
              ['peso_g', 'Peso (g)'],
            ] as const
          ).map(([key, label]) => (
            <label key={key}>
              <span className="field-label">{label}</span>
              <input
                className="input num"
                type="number"
                min="0"
                aria-label={label}
                value={cfg.ml_envio[key]}
                onChange={(e) =>
                  patch('ml_envio', { [key]: num(e.target.value) })
                }
              />
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset disabled={!isAdmin || status === 'loading'}>
        <legend>Alerta de stock bajo</legend>
        <p className="muted ml-note">
          Todos los días a las 9:00 se crea un aviso en “Avisos y tareas” para
          imprimir los productos que se venden seguido y se están quedando sin
          stock (no los que se fabrican a pedido).
        </p>
        <div className="ml-settings__row">
          <label>
            <span className="field-label">Avisar si quedan (o menos)</span>
            <input
              className="input num"
              type="number"
              min="0"
              aria-label="Avisar si quedan"
              value={cfg.stock_alert.umbral}
              onChange={(e) =>
                patch('stock_alert', { umbral: num(e.target.value) })
              }
            />
          </label>
          <label>
            <span className="field-label">
              y vendiste al menos (en 30 días)
            </span>
            <input
              className="input num"
              type="number"
              min="1"
              aria-label="Vendidos en 30 días"
              value={cfg.stock_alert.min_vendidos_30d}
              onChange={(e) =>
                patch('stock_alert', { min_vendidos_30d: num(e.target.value) })
              }
            />
          </label>
        </div>
      </fieldset>

      {isAdmin ? (
        <button
          type="button"
          className="btn btn--primary"
          disabled={!dirty || saving}
          onClick={() => void save()}
        >
          {saving ? 'Guardando…' : 'Guardar ajustes'}
        </button>
      ) : (
        <p className="muted">Solo el admin puede cambiar los ajustes.</p>
      )}
    </div>
  )
}
