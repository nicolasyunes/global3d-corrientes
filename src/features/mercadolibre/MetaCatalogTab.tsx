import { useEffect, useState } from 'react'
import { useOperator } from '@/features/operators/operator-context'
import { loadFeedUrl } from './metaCatalog.api'

// Catálogo para Instagram Shopping y WhatsApp Business: Meta lee una lista de
// productos desde una dirección con clave (función meta-feed) una vez por día.
export default function MetaCatalogTab() {
  const { isAdmin } = useOperator()
  const [url, setUrl] = useState<string | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!isAdmin) return
    loadFeedUrl()
      .then((u) => {
        setUrl(u)
        setStatus('ready')
      })
      .catch(() => setStatus('error'))
  }, [isAdmin])

  async function copy() {
    if (!url) return
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="ml-tab ml-meta">
      <div className="card">
        <h2 className="card__title">Catálogo para Instagram y WhatsApp</h2>
        <p className="muted">
          Tus productos se pueden mostrar en Instagram Shopping y en el catálogo
          de WhatsApp Business. Meta lee esta lista sola, una vez por día, así
          que los precios y el stock se actualizan sin que hagas nada.
        </p>

        {isAdmin ? (
          <div className="ml-meta__url">
            <label className="field-label" htmlFor="meta-feed-url">
              Dirección de la lista
            </label>
            <div className="ml-meta__row">
              <input
                id="meta-feed-url"
                className="input"
                readOnly
                value={
                  status === 'loading'
                    ? 'Cargando…'
                    : (url ?? 'Todavía no hay una dirección generada')
                }
                onFocus={(e) => e.currentTarget.select()}
              />
              <button
                type="button"
                className="btn btn--dark"
                disabled={!url}
                onClick={() => void copy()}
              >
                {copied ? 'Copiada' : 'Copiar'}
              </button>
            </div>
            {status === 'error' && (
              <p className="banner banner--error" role="alert">
                No se pudo leer la dirección.
              </p>
            )}
            <p className="muted ml-note">
              La dirección lleva una clave: no la compartas. Es solo lectura y
              publica únicamente lo que ya ve el público en la tienda.
            </p>
          </div>
        ) : (
          <p className="muted">Solo el admin ve la dirección de la lista.</p>
        )}
      </div>

      <div className="card">
        <h2 className="card__title">Qué entra al catálogo</h2>
        <p className="muted">
          Los productos activos que tengan marcado Instagram en su ficha, con
          precio, foto y publicados en la tienda. El precio es el de la tienda
          web. Para sacar un producto, desmarcá Instagram en su ficha (“Dónde se
          vende”).
        </p>
      </div>

      <div className="card">
        <h2 className="card__title">Cómo conectarlo (una sola vez)</h2>
        <ol className="ml-steps">
          <li>
            Entrá a <strong>Commerce Manager</strong>{' '}
            (business.facebook.com/commerce) con la cuenta de Global 3D y elegí
            el catálogo.
          </li>
          <li>
            En <strong>Orígenes de datos</strong> agregá productos con una{' '}
            <strong>lista de datos programada</strong>, pegá la dirección de
            arriba y elegí que se actualice todos los días.
          </li>
          <li>
            <strong>Instagram:</strong> en la cuenta de Instagram, Configuración
            → Compras (Instagram Shopping), conectá ese catálogo.{' '}
            <strong>WhatsApp Business:</strong> Herramientas comerciales →
            Catálogo, conectá el mismo catálogo.
          </li>
        </ol>
        <p className="banner">
          Si el catálogo ya tiene productos cargados por otra aplicación, van a
          aparecer repetidos. Usá un catálogo vacío o borrá los viejos antes de
          conectar esta lista.
        </p>
        <p className="muted ml-note">
          Los nombres de los pasos en Meta cambian de vez en cuando: si no los
          encontrás, avisá y lo vemos.
        </p>
      </div>
    </div>
  )
}
