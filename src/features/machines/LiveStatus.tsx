import { hoursText } from '@/features/capacity/capacity'
import type { LiveRow } from './machines.api'

// The agent reports every 10 s; after this it is taken as gone.
const STALE_MS = 90_000

const TEXT: Record<string, string> = {
  idle: 'libre',
  printing: 'imprimiendo',
  paused: 'en pausa',
  finished: 'terminó',
  error: 'con error',
  offline: 'sin señal',
}

export default function LiveStatus({ live }: { live: LiveRow }) {
  const stale = Date.now() - new Date(live.updated_at).getTime() > STALE_MS
  const state = stale ? 'offline' : live.state
  const active = state === 'printing' || state === 'paused'
  return (
    <p className="mq-live" data-live={state}>
      La impresora: <strong>{TEXT[state] ?? state}</strong>
      {active && live.progress !== null && ` · ${live.progress}%`}
      {active &&
        live.remaining_seconds !== null &&
        ` · faltan ${hoursText(live.remaining_seconds / 3600)}`}
      {state !== 'offline' && state !== 'idle' && live.file_name && (
        <span className="muted"> · {live.file_name}</span>
      )}
    </p>
  )
}
