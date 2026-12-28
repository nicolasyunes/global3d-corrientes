export type State =
  'offline' | 'idle' | 'printing' | 'paused' | 'finished' | 'error'

export interface Status {
  state: State
  file_name: string | null
  progress: number | null
  remaining_seconds: number | null
}

export const OFFLINE: Status = {
  state: 'offline',
  file_name: null,
  progress: null,
  remaining_seconds: null,
}

const BAMBU: Record<string, State> = {
  IDLE: 'idle',
  PREPARE: 'printing',
  SLICING: 'printing',
  RUNNING: 'printing',
  PAUSE: 'paused',
  FINISH: 'finished',
  FAILED: 'error',
}

const KLIPPER: Record<string, State> = {
  standby: 'idle',
  printing: 'printing',
  paused: 'paused',
  complete: 'finished',
  cancelled: 'idle',
  error: 'error',
}

const percent = (n: number) => Math.min(100, Math.max(0, Math.round(n)))

export interface BambuReport {
  gcode_state?: string
  mc_percent?: number
  mc_remaining_time?: number // minutos
  subtask_name?: string
}

export function fromBambu(r: BambuReport): Status {
  const state = BAMBU[r.gcode_state ?? '']
  if (!state) return OFFLINE
  const active = state === 'printing' || state === 'paused'
  return {
    state,
    file_name: r.subtask_name || null,
    progress: r.mc_percent === undefined ? null : percent(r.mc_percent),
    remaining_seconds:
      active && r.mc_remaining_time !== undefined
        ? Math.max(0, Math.round(r.mc_remaining_time * 60))
        : null,
  }
}

export interface KlipperObjects {
  print_stats: { state: string; filename: string; print_duration: number }
  virtual_sdcard: { progress: number } // 0 a 1
}

export function fromKlipper({
  print_stats: job,
  virtual_sdcard: sd,
}: KlipperObjects): Status {
  const state = KLIPPER[job.state] ?? 'offline'
  const active = state === 'printing' || state === 'paused'
  return {
    state,
    file_name: job.filename || null,
    progress: percent(sd.progress * 100),
    // Klipper no informa lo que falta: se proyecta desde el avance.
    remaining_seconds:
      active && sd.progress > 0.01
        ? Math.round((job.print_duration / sd.progress) * (1 - sd.progress))
        : null,
  }
}
