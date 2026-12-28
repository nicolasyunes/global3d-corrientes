import mqtt from 'mqtt'
import {
  fromBambu,
  fromKlipper,
  OFFLINE,
  type BambuReport,
  type KlipperObjects,
  type Status,
} from './status'

export type PrinterConfig = { name: string } & (
  | { type: 'bambu'; ip: string; serial: string; accessCode: string }
  | { type: 'klipper'; ip: string }
)

export type Reader = () => Promise<Status>

const PUSHALL_MS = 5 * 60_000
const SILENCE_MS = PUSHALL_MS + 60_000

function bambu(cfg: PrinterConfig & { type: 'bambu' }): Reader {
  const report: BambuReport = {}
  let lastSeen = 0
  const client = mqtt.connect(`mqtts://${cfg.ip}:8883`, {
    username: 'bblp',
    password: cfg.accessCode,
    rejectUnauthorized: false, // la impresora usa un certificado propio
  })
  const pushAll = () =>
    client.publish(
      `device/${cfg.serial}/request`,
      JSON.stringify({ pushing: { sequence_id: '0', command: 'pushall' } }),
    )
  client.on('connect', () => {
    client.subscribe(`device/${cfg.serial}/report`)
    pushAll()
  })
  client.on('message', (_topic, payload) => {
    try {
      const { print } = JSON.parse(payload.toString())
      if (!print) return
      Object.assign(report, print) // llegan datos parciales
      lastSeen = Date.now()
    } catch {
      // mensaje ilegible: se espera el siguiente
    }
  })
  client.on('error', (e) => console.error(`${cfg.name}: ${e.message}`))
  setInterval(() => {
    if (client.connected) pushAll()
  }, PUSHALL_MS)
  return async () =>
    client.connected && Date.now() - lastSeen < SILENCE_MS
      ? fromBambu(report)
      : OFFLINE
}

function klipper(cfg: PrinterConfig & { type: 'klipper' }): Reader {
  return async () => {
    try {
      const res = await fetch(
        `http://${cfg.ip}/printer/objects/query?print_stats&virtual_sdcard`,
        { signal: AbortSignal.timeout(4000) },
      )
      const body = (await res.json()) as {
        result: { status: KlipperObjects }
      }
      return fromKlipper(body.result.status)
    } catch {
      return OFFLINE
    }
  }
}

// Impresora simulada: avanza sola, para probar sin estar en el taller.
export function mock(offset: number): Reader {
  const start = Date.now() - offset * 7 * 60_000
  const total = 60 * 60
  return async () => {
    const done = ((Date.now() - start) / 1000) % total
    return {
      state: 'printing',
      file_name: 'simulado',
      progress: Math.round((done / total) * 100),
      remaining_seconds: Math.round(total - done),
    }
  }
}

export const reader = (cfg: PrinterConfig): Reader =>
  cfg.type === 'bambu' ? bambu(cfg) : klipper(cfg)
