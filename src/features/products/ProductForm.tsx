import { useEffect, useRef, useState, type FormEvent } from 'react'
import { getCorreoConfig } from '@/features/shipping/shipping.api'
import type { ShipBox } from '@/features/shipping/shipping'
import { Link, useNavigate, useParams } from 'react-router-dom'
import Icon from '@/components/Icon'
import { useOperator } from '@/features/operators/operator-context'
import { colorSwatch } from '@/features/production/pieces'
import {
  createProduct,
  getProduct,
  listProductImages,
  listProductParts,
  saveProductParts,
  updateProduct,
  uploadProductImage,
  type ProductImageRow,
  type ProductRow,
} from './products.api'
import type { ProductPlate } from '@/features/capacity/productPlates'
import {
  listProductPlates,
  saveProductPlates,
} from '@/features/capacity/productPlates.api'
import ProductPlates from './ProductPlates'
import { cleanParts, newPartDraft, partQty, type PartDraft } from './parts'
import {
  buildProductPatch,
  emptyProductDraft,
  validateProduct,
  withoutPriceUnlessAdmin,
  type FieldErrors,
  type ProductDraft,
} from './validation'
import ProductActivity from './ProductActivity'
import ProductImageGallery, { PhotoGrid } from './ProductImageGallery'
import { ShopLinkSection } from './ShopLinkSection'
import {
  emptyShopLink,
  validateShopLink,
  type ShopFamilyOption,
  type ShopLinkDraft,
} from './shopLink'
import {
  draftFromFamilies,
  listShopFamilies,
  saveProductShopLink,
} from './shopLink.api'
import { parseMoney } from '@/features/orders/orderDraft'
import ChannelPriceFields from './ChannelPriceFields'
import {
  channelPriceError,
  emptyChannelDraft,
  loadChannelPrices,
  saveChannelPrices,
  type ChannelDraft,
} from './channelPrices'
import type { PriceRule } from '@/features/mercadolibre/ml'
import './products.css'

const COMMON_COLORS = [
  'negro',
  'blanco',
  'rojo',
  'azul',
  'celeste',
  'amarillo',
  'dorado',
  'plateado',
  'gris',
  'verde',
  'rosa',
  'naranja',
  'violeta',
  'marrón',
  'piel',
]

function draftFromProduct(product: ProductRow): ProductDraft {
  return {
    name: product.name,
    description: product.description ?? '',
    basePrice: product.base_price === null ? '' : String(product.base_price),
    stockQuantity: String(product.stock_quantity),
    active: product.active,
  }
}

function PartsEditor({
  parts,
  onChange,
}: {
  parts: PartDraft[]
  onChange: (next: PartDraft[]) => void
}) {
  function patch(key: string, change: Partial<PartDraft>) {
    onChange(parts.map((p) => (p.key === key ? { ...p, ...change } : p)))
  }
  function move(index: number, delta: number) {
    const next = [...parts]
    const [row] = next.splice(index, 1)
    next.splice(index + delta, 0, row)
    onChange(next)
  }

  return (
    <div className="parts-editor">
      {parts.length > 0 && (
        <ol className="parts-editor__list">
          {parts.map((part, index) => {
            const hex = colorSwatch(part.color)
            return (
              <li key={part.key} className="parts-editor__row">
                <span
                  className={`swatch${hex ? '' : ' swatch--unknown'}`}
                  style={hex ? { background: hex } : undefined}
                  aria-hidden="true"
                />
                <input
                  className="input"
                  placeholder="Pieza (ej: cabeza)"
                  aria-label={`Pieza ${index + 1}`}
                  value={part.label}
                  onChange={(e) => patch(part.key, { label: e.target.value })}
                />
                <input
                  className="input"
                  placeholder="Color"
                  list="part-colors"
                  aria-label={`Color de la pieza ${index + 1}`}
                  value={part.color}
                  onChange={(e) => patch(part.key, { color: e.target.value })}
                />
                <label className="parts-editor__qty">
                  <span aria-hidden="true">×</span>
                  <input
                    className="input"
                    type="number"
                    min={1}
                    inputMode="numeric"
                    aria-label={`Cantidad por unidad de la pieza ${index + 1}`}
                    value={part.quantity}
                    onChange={(e) =>
                      patch(part.key, { quantity: e.target.value })
                    }
                  />
                </label>
                <div className="parts-editor__actions">
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Subir pieza ${index + 1}`}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Bajar pieza ${index + 1}`}
                    disabled={index === parts.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Quitar pieza ${index + 1}`}
                    onClick={() =>
                      onChange(parts.filter((p) => p.key !== part.key))
                    }
                  >
                    <Icon name="trash" size={16} />
                  </button>
                </div>
              </li>
            )
          })}
        </ol>
      )}
      <button
        type="button"
        className="btn btn--ghost btn--sm"
        onClick={() => onChange([...parts, newPartDraft()])}
      >
        <Icon name="plus" size={16} />
        Agregar pieza
      </button>
      <datalist id="part-colors">
        {COMMON_COLORS.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
    </div>
  )
}

// Ficha de un producto guardado (/admin/productos/nuevo y /:id). Lo central es
// la lista de piezas: al cargar un pedido con este producto, esas piezas (con
// sus colores, × la cantidad pedida) aparecen solas en el checklist.
export default function ProductForm() {
  const { id } = useParams<{ id: string }>()
  const isEdit = Boolean(id)
  const navigate = useNavigate()
  const { current, isAdmin } = useOperator()

  const [draft, setDraft] = useState<ProductDraft>(emptyProductDraft())
  // Stock al abrir la ficha: solo se manda si el usuario lo cambió.
  const [loadedStock, setLoadedStock] = useState<number | null>(null)
  const [parts, setParts] = useState<PartDraft[]>([])
  const [errors, setErrors] = useState<FieldErrors>({})
  const [plates, setPlates] = useState<ProductPlate[]>([])
  // null until loaded (or if it fails): then they are neither shown nor saved.
  const [savedPlates, setSavedPlates] = useState<ProductPlate[] | null>(
    isEdit ? null : [],
  )
  useEffect(() => {
    if (!id) return
    let cancelled = false
    listProductPlates(id)
      .then((all) => {
        if (cancelled) return
        const rows = all.get(id) ?? []
        setPlates(rows)
        setSavedPlates(rows)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [id])
  const [images, setImages] = useState<ProductImageRow[]>([])
  const [loading, setLoading] = useState(isEdit)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [shopLink, setShopLink] = useState<ShopLinkDraft>(emptyShopLink())
  const [families, setFamilies] = useState<ShopFamilyOption[]>([])
  const [shopStatus, setShopStatus] = useState<'loading' | 'ready' | 'error'>(
    'loading',
  )
  const [shopError, setShopError] = useState<string | null>(null)
  const [channels, setChannels] = useState<ChannelDraft>(emptyChannelDraft())
  const [showChannelErrors, setShowChannelErrors] = useState(false)
  // null mientras no cargan (o si fallan): ahí no se muestran ni se guardan.
  const [loadedPrices, setLoadedPrices] = useState<{
    rules: PriceRule[]
    draft: ChannelDraft
  } | null>(null)
  useEffect(() => {
    let cancelled = false
    loadChannelPrices(id)
      .then((loaded) => {
        if (cancelled) return
        setLoadedPrices(loaded)
        setChannels(loaded.draft)
      })
      .catch(() => {
        if (!cancelled) setLoadedPrices(null)
      })
    return () => {
      cancelled = true
    }
  }, [id])
  const [shipBox, setShipBox] = useState('')
  // Dónde se vende (web / MercadoLibre / Instagram) y costo de fabricación.
  const [sell, setSell] = useState({ web: true, ml: true, instagram: true })
  const [unitCost, setUnitCost] = useState('')
  const [boxes, setBoxes] = useState<ShipBox[]>([])
  useEffect(() => {
    getCorreoConfig()
      .then((c) => setBoxes(c.cajas))
      .catch(() => setBoxes([]))
  }, [])

  useEffect(() => {
    let cancelled = false
    listShopFamilies()
      .then((list) => {
        if (cancelled) return
        setFamilies(list)
        if (id) setShopLink(draftFromFamilies(id, list) ?? emptyShopLink())
        setShopStatus('ready')
      })
      .catch(() => {
        if (!cancelled) setShopStatus('error')
      })
    return () => {
      cancelled = true
    }
  }, [id])
  // New products: photos wait here and upload right after the product exists.
  const [pendingPhotos, setPendingPhotos] = useState<
    { key: string; file: File; url: string }[]
  >([])
  const pendingRef = useRef(pendingPhotos)
  pendingRef.current = pendingPhotos
  useEffect(
    () => () => pendingRef.current.forEach((p) => URL.revokeObjectURL(p.url)),
    [],
  )

  function addPendingPhotos(files: File[]) {
    setPendingPhotos((prev) => [
      ...prev,
      ...files.map((file) => ({
        key: crypto.randomUUID(),
        file,
        url: URL.createObjectURL(file),
      })),
    ])
  }

  function movePendingPhoto(index: number, delta: number) {
    setPendingPhotos((prev) => {
      const next = [...prev]
      ;[next[index], next[index + delta]] = [next[index + delta], next[index]]
      return next
    })
  }

  function removePendingPhoto(index: number) {
    setPendingPhotos((prev) => {
      URL.revokeObjectURL(prev[index].url)
      return prev.filter((_, i) => i !== index)
    })
  }

  useEffect(() => {
    if (!id) {
      setParts([newPartDraft()])
      return
    }
    let cancelled = false
    Promise.all([getProduct(id), listProductImages(id), listProductParts(id)])
      .then(([product, imgs, rows]) => {
        if (cancelled) return
        if (!product) {
          setLoadError('Producto no encontrado.')
          return
        }
        setDraft(draftFromProduct(product))
        setShipBox(product.ship_box ?? '')
        setSell({
          web: product.sell_web !== false,
          ml: product.sell_ml !== false,
          instagram: product.sell_instagram !== false,
        })
        setUnitCost(product.unit_cost == null ? '' : String(product.unit_cost))
        setLoadedStock(product.stock_quantity)
        setImages(imgs)
        setParts(
          rows.map((r) =>
            newPartDraft({
              label: r.label,
              color: r.color ?? '',
              quantity: r.quantity,
            }),
          ),
        )
      })
      .catch((err) => {
        if (!cancelled)
          setLoadError(
            err instanceof Error
              ? err.message
              : 'No se pudo cargar el producto.',
          )
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [id])

  function setField<K extends keyof ProductDraft>(
    field: K,
    value: ProductDraft[K],
  ) {
    setDraft((prev) => ({ ...prev, [field]: value }))
    setErrors((prev) => {
      if (!(field in prev)) return prev
      const next: FieldErrors = { ...prev }
      delete next[field]
      return next
    })
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (
      isAdmin &&
      unitCost.trim() !== '' &&
      !((parseMoney(unitCost) ?? -1) >= 0)
    ) {
      setSubmitError('El costo tiene que ser un número de 0 en adelante.')
      return
    }
    const nextErrors = validateProduct(draft)
    const shopProblem =
      shopStatus === 'ready'
        ? validateShopLink(shopLink, families, id ?? null)
        : null
    setShopError(shopProblem)
    const channelProblem = Object.values(channels).some(channelPriceError)
    setShowChannelErrors(channelProblem)
    if (Object.keys(nextErrors).length > 0 || shopProblem || channelProblem) {
      setErrors(nextErrors)
      return
    }
    setErrors({})
    setSubmitting(true)
    setSubmitError(null)
    try {
      // El precio de lista lo ve todo el equipo, pero solo el admin lo cambia.
      const patch = {
        ...withoutPriceUnlessAdmin(
          buildProductPatch(draft, isEdit ? loadedStock : null),
          isAdmin,
        ),
        ship_box: shipBox || null,
        sell_web: sell.web,
        sell_ml: sell.ml,
        sell_instagram: sell.instagram,
        // El costo lo ve y lo cambia solo el admin.
        ...(isAdmin ? { unit_cost: parseMoney(unitCost) } : {}),
        // Queda en el historial quién lo creó o cambió.
        updated_by: current?.id ?? null,
      }
      const saved =
        isEdit && id
          ? await updateProduct(id, patch)
          : await createProduct(patch)
      await saveProductParts(saved.id, cleanParts(parts))
      if (savedPlates && plates !== savedPlates) {
        try {
          await saveProductPlates(
            saved.id,
            plates,
            savedPlates,
            current?.id ?? null,
          )
        } catch (err) {
          setSubmitError(
            `El producto se guardó, pero no se pudo guardar el archivo laminado${
              err instanceof Error ? `: ${err.message}` : '.'
            }`,
          )
          if (!isEdit) navigate(`/admin/productos/${saved.id}`)
          return
        }
      }
      if (isAdmin && loadedPrices) {
        try {
          await saveChannelPrices(saved.id, channels, loadedPrices.draft)
        } catch (err) {
          setSubmitError(
            `El producto se guardó, pero no se pudieron guardar los precios del local y MercadoLibre${
              err instanceof Error ? `: ${err.message}` : '.'
            }`,
          )
          if (!isEdit) navigate(`/admin/productos/${saved.id}`)
          return
        }
      }
      if (shopStatus === 'ready') {
        try {
          await saveProductShopLink(saved.id, shopLink, families)
        } catch (err) {
          // El producto ya existe: se abre para reintentar solo la tienda.
          setSubmitError(
            `El producto se guardó, pero no se pudo actualizar la tienda${
              err instanceof Error ? `: ${err.message}` : '.'
            }`,
          )
          if (!isEdit) navigate(`/admin/productos/${saved.id}`)
          return
        }
      }
      if (!isEdit && pendingPhotos.length) {
        try {
          for (const [position, photo] of pendingPhotos.entries())
            await uploadProductImage(saved.id, photo.file, position)
        } catch {
          // The product exists already: open it so the photos can be retried
          // there instead of saving (and duplicating) it again.
          navigate(`/admin/productos/${saved.id}`)
          return
        }
      }
      navigate('/admin/productos')
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'No se pudo guardar el producto.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) return <p className="muted">Cargando…</p>

  if (loadError) {
    return (
      <>
        <p className="banner banner--error" role="alert">
          {loadError}
        </p>
        <Link to="/admin/productos" className="back">
          <Icon name="back" size={16} /> Volver a productos
        </Link>
      </>
    )
  }

  const filled = cleanParts(parts)
  const totalPerUnit = filled.reduce((sum, p) => sum + partQty(p.quantity), 0)
  const cover = isEdit ? images[0]?.url : pendingPhotos[0]?.url

  return (
    <form className="pform" onSubmit={handleSubmit} noValidate>
      <Link to="/admin/productos" className="back">
        <Icon name="back" size={16} /> Productos
      </Link>
      <div className="page-head">
        <div className="page-head__main">
          <p className="eyebrow">
            {isEdit ? 'Producto guardado' : 'Nuevo producto'}
          </p>
          <h1 className="page-title">
            {draft.name.trim() || (isEdit ? 'Producto' : 'Nuevo producto')}
          </h1>
        </div>
      </div>

      {submitError && (
        <p className="banner banner--error" role="alert">
          {submitError}
        </p>
      )}

      <div className="pform__stack">
        <section className="card pform__hero">
          <div className="pform__cover" aria-hidden="true">
            {cover ? <img src={cover} alt="" /> : <Icon name="box" size={34} />}
          </div>
          <div className="pform__fields">
            <label className="field-label" htmlFor="product-name">
              Nombre del producto
            </label>
            <input
              id="product-name"
              className="input pform__name"
              placeholder="Ej: Vaso milkshake Spiderman"
              value={draft.name}
              onChange={(e) => setField('name', e.target.value)}
              aria-invalid={Boolean(errors.name)}
            />
            {errors.name ? (
              <p className="pform__err">{errors.name}</p>
            ) : (
              <p className="muted pform__hint">
                Es el nombre que se escribe al cargar el pedido.
              </p>
            )}

            <div className="pform__row">
              <div>
                <label className="field-label" htmlFor="product-price">
                  Precio de lista ($)
                </label>
                <input
                  id="product-price"
                  className="input num"
                  inputMode="decimal"
                  placeholder={isAdmin ? '0' : '—'}
                  value={draft.basePrice}
                  readOnly={!isAdmin}
                  title={isAdmin ? undefined : 'Solo el admin cambia el precio'}
                  onChange={(e) => setField('basePrice', e.target.value)}
                  aria-invalid={Boolean(errors.basePrice)}
                />
                {errors.basePrice && (
                  <p className="pform__err">{errors.basePrice}</p>
                )}
              </div>
              <div>
                <label className="field-label" htmlFor="product-stock">
                  Stock armado
                </label>
                <input
                  id="product-stock"
                  className="input num"
                  inputMode="numeric"
                  value={draft.stockQuantity}
                  onChange={(e) => setField('stockQuantity', e.target.value)}
                  aria-invalid={Boolean(errors.stockQuantity)}
                />
                {errors.stockQuantity && (
                  <p className="pform__err">{errors.stockQuantity}</p>
                )}
              </div>
              <label className="pform__switch">
                <input
                  type="checkbox"
                  checked={draft.active}
                  onChange={(e) => setField('active', e.target.checked)}
                />
                <span className="pform__switch-track" aria-hidden="true" />
                <span>
                  <strong>{draft.active ? 'Activo' : 'Pausado'}</strong>
                  <small>
                    {draft.active
                      ? 'Aparece al cargar pedidos'
                      : 'No aparece en pedidos'}
                  </small>
                </span>
              </label>
            </div>

            {loadedPrices && (
              <ChannelPriceFields
                draft={channels}
                onChange={setChannels}
                rules={loadedPrices.rules}
                basePrice={draft.basePrice}
                isAdmin={isAdmin}
                showErrors={showChannelErrors}
              />
            )}

            <label className="field-label" htmlFor="product-description">
              Notas para el taller
            </label>
            <textarea
              id="product-description"
              className="input pform__textarea"
              rows={2}
              placeholder="Archivo, tiempos, relleno, cómo se arma…"
              value={draft.description}
              onChange={(e) => setField('description', e.target.value)}
            />
          </div>
        </section>

        <section className="card">
          <div className="card__head">
            <h2 className="card__title">Dónde se vende</h2>
          </div>
          <div className="pform__row">
            {(
              [
                ['web', 'Tienda web'],
                ['ml', 'MercadoLibre'],
                ['instagram', 'Instagram'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="pform__switch">
                <input
                  type="checkbox"
                  checked={sell[key]}
                  onChange={(e) =>
                    setSell((v) => ({ ...v, [key]: e.target.checked }))
                  }
                />
                <span className="pform__switch-track" aria-hidden="true" />
                <span>
                  <strong>{label}</strong>
                  <small>
                    {sell[key] ? 'Se vende acá' : 'No se vende acá'}
                  </small>
                </span>
              </label>
            ))}
          </div>
          <p className="muted pform__hint">
            Al desmarcar MercadoLibre, la publicación se pausa en ese momento;
            al volver a marcarlo, se reactiva. Desmarcar la tienda web lo saca
            del catálogo público. El local y WhatsApp no cambian.
          </p>
          {isAdmin && (
            <div>
              <label className="field-label" htmlFor="product-cost">
                Costo de fabricación ($)
              </label>
              <input
                id="product-cost"
                className="input num"
                inputMode="decimal"
                placeholder="Para calcular tu margen"
                value={unitCost}
                onChange={(e) => setUnitCost(e.target.value)}
              />
              <p className="muted pform__hint">
                Material, luz y desgaste por unidad (la calculadora te lo da).
                Solo lo ve el admin; sirve para mostrar cuánto te queda en cada
                canal.
              </p>
            </div>
          )}
        </section>

        <section className="card">
          <div className="card__head">
            <h2 className="card__title">Piezas para imprimir</h2>
            <span className="spacer" />
            {filled.length > 0 && (
              <span className="badge num">
                {filled.length} pieza{filled.length === 1 ? '' : 's'} ·{' '}
                {totalPerUnit} por unidad
              </span>
            )}
          </div>
          <p className="muted pform__hint">
            Cuando cargues un pedido con este producto, estas piezas aparecen
            solas en el checklist, multiplicadas por la cantidad pedida. Los
            colores se pueden cambiar en cada pedido.
          </p>
          <PartsEditor parts={parts} onChange={setParts} />
        </section>

        {savedPlates && (
          <section className="card">
            <div className="card__head">
              <h2 className="card__title">Archivo laminado</h2>
              <span className="muted pform__optional">opcional</span>
            </div>
            <p className="muted pform__hint">
              Se carga una vez. Los pedidos de este producto toman de acá las
              horas, los gramos y los colores. “Unidades” es cuántos productos
              salen de imprimir la placa una vez.
            </p>
            <ProductPlates plates={plates} onChange={setPlates} />
          </section>
        )}

        <section className="card">
          <div className="card__head">
            <h2 className="card__title">Fotos</h2>
            <span className="muted pform__optional">opcional</span>
          </div>
          {isEdit && id ? (
            <ProductImageGallery
              productId={id}
              images={images}
              onChange={setImages}
            />
          ) : (
            <PhotoGrid
              tiles={pendingPhotos.map((p) => ({ key: p.key, url: p.url }))}
              onAdd={addPendingPhotos}
              onMove={movePendingPhoto}
              onRemove={removePendingPhoto}
            />
          )}
        </section>

        <ShopLinkSection
          draft={shopLink}
          onChange={(next) => {
            setShopLink(next)
            setShopError(null)
          }}
          families={families}
          status={shopStatus}
          error={shopError}
          productName={draft.name}
          boxes={boxes}
          shipBox={shipBox}
          onShipBox={setShipBox}
        />

        {isEdit && id && <ProductActivity productId={id} />}
      </div>

      <div className="pform__footer">
        <Link to="/admin/productos" className="btn btn--ghost">
          Cancelar
        </Link>
        <button
          type="submit"
          className="btn btn--primary"
          disabled={submitting}
        >
          {submitting
            ? pendingPhotos.length
              ? 'Guardando y subiendo fotos…'
              : 'Guardando…'
            : 'Guardar producto'}
        </button>
      </div>
    </form>
  )
}
