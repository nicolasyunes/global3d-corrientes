import { createClient } from '@supabase/supabase-js'
import { readFile } from 'node:fs/promises'
import { mock, reader, type PrinterConfig } from './printers'

const EVERY_MS = 10_000
// La simulación nunca escribe en la base: el taller vería datos inventados.
const simulate = process.env.MOCK === '1'

function env(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`Falta ${name} en el .env`)
  return value
}

const file = simulate ? 'printers.example.json' : 'printers.json'
const configs = JSON.parse(
  await readFile(new URL(`../${file}`, import.meta.url), 'utf8'),
) as PrinterConfig[]
const printers = configs.map((c, i) => ({
  name: c.name,
  read: simulate ? mock(i) : reader(c),
}))

const db = simulate
  ? null
  : createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'))
const token = simulate ? '' : env('AGENT_TOKEN')

async function tick() {
  const rows = await Promise.all(
    printers.map(async (p) => ({ printer: p.name, ...(await p.read()) })),
  )
  if (!db) return console.table(rows)
  const { data, error } = await db.rpc('report_printer_status', {
    p_token: token,
    p_rows: rows,
  })
  if (error) console.error(error.message)
  else if (data !== rows.length)
    console.warn('Hay nombres que no coinciden con los de Máquinas')
}

async function loop() {
  try {
    await tick()
  } catch (e) {
    console.error(e)
  }
  setTimeout(loop, EVERY_MS)
}
void loop()
