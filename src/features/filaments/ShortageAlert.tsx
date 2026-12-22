import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { listLines } from './filaments.api'
import { project, type Demand } from './projection'
import { listPendingPieces } from './projection.api'
import { parseGrams, readSettings } from './projectionSettings'
import './count.css'

const SHOWN = 3

// "Falta filamento: Azul (3), Gris (1)". Silent when everything is covered or
// when it cannot load.
export default function ShortageAlert() {
  const [short, setShort] = useState<Demand[]>([])

  useEffect(() => {
    let alive = true
    const settings = readSettings()
    Promise.all([listLines(), listPendingPieces()])
      .then(([lines, pieces]) => {
        if (!alive) return
        const result = project(lines, pieces, {
          marginPct: parseGrams(settings.margin) ?? 0,
          includeWaiting: settings.waiting,
        })
        // Without any filament loaded there is nothing to compare against.
        setShort(lines.length ? result.demands.filter((d) => d.toBuy > 0) : [])
      })
      .catch(() => alive && setShort([]))
    return () => {
      alive = false
    }
  }, [])

  if (short.length === 0) return null
  const names = short
    .slice(0, SHOWN)
    .map((d) => `${d.name} (${d.toBuy})`)
    .join(', ')
  const rest = short.length - SHOWN
  return (
    <p className="ct-reminder" role="status">
      <span>
        Falta filamento para lo cargado: {names}
        {rest > 0 && ` y ${rest} más`}
      </span>
      <Link to="/admin/filamentos?vista=proyeccion">Ver proyección</Link>
    </p>
  )
}
