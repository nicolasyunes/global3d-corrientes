import { supabase } from '@/lib/supabase'
import type { Database, Json } from '@/lib/database.types'
import {
  groupOf,
  type LoadOrder,
  type Progress,
  type WorkshopConfig,
} from './capacity'

type Tables = Database['public']['Tables']
export type CapacityRow = Tables['workshop_capacity']['Row']

// "Impreso" and beyond never take a machine again.
const PRINTED = '(post_processing,finished,delivered,cancelled)'

export function toConfig(
  row: CapacityRow,
  printers: readonly { machine_group: string }[],
): WorkshopConfig {
  const machines = { multicolor: 0, cama_grande: 0 }
  for (const p of printers) machines[groupOf(p.machine_group)] += 1
  return {
    use: row.use_pct / 100,
    target: row.target_pct / 100,
    hours: {
      chico: Number(row.hours_chico),
      mediano: Number(row.hours_mediano),
      grande: Number(row.hours_grande),
      muy_grande: Number(row.hours_muy_grande),
    },
    machines,
    openFrom: row.open_from.slice(0, 5),
    openTo: row.open_to.slice(0, 5),
    openDays: row.open_days,
  }
}

export async function getWorkshopConfig(): Promise<WorkshopConfig> {
  const [capacity, printers] = await Promise.all([
    supabase.from('workshop_capacity').select('*').single(),
    supabase.from('printers').select('machine_group').eq('active', true),
  ])
  if (capacity.error) throw new Error(capacity.error.message)
  if (printers.error) throw new Error(printers.error.message)
  return toConfig(capacity.data, printers.data ?? [])
}

export async function saveWorkshopConfig(
  cfg: Omit<WorkshopConfig, 'machines'>,
  admin: { id: string; pin: string },
): Promise<void> {
  const values: Json = {
    use_pct: Math.round(cfg.use * 100),
    target_pct: Math.round(cfg.target * 100),
    hours_chico: cfg.hours.chico,
    hours_mediano: cfg.hours.mediano,
    hours_grande: cfg.hours.grande,
    hours_muy_grande: cfg.hours.muy_grande,
    open_from: cfg.openFrom,
    open_to: cfg.openTo,
    open_days: cfg.openDays,
  }
  const { error } = await supabase.rpc('set_workshop_capacity', {
    p_values: values,
    p_admin: admin.id,
    p_admin_pin: admin.pin,
  })
  if (error) throw new Error(error.message)
}

export interface QueueOrder extends LoadOrder {
  title: string | null
  customer: string
  urgent: boolean
  // Something nobody put to print yet.
  waitingPieces: boolean
}

export interface WorkLoad {
  orders: QueueOrder[]
  progress: Record<string, Progress>
}

interface Raw extends Omit<LoadOrder, 'print_hours'> {
  title: string | null
  urgent: boolean
  print_hours: number | string | null
  customers: { name: string } | null
  order_production_tasks:
    { quantity_done: number; quantity_total: number; status: string }[] | null
  order_plates:
    { copies: number; done_copies: number; print_seconds: number }[] | null
}

// How far an order is, whichever says more: its pieces or its plates.
export function progressOfOrder(
  tasks: { quantity_done: number; quantity_total: number }[],
  plates: { copies: number; done_copies: number; print_seconds: number }[],
): Progress {
  const pieces = {
    done: tasks.reduce((n, t) => n + t.quantity_done, 0),
    total: tasks.reduce((n, t) => n + t.quantity_total, 0),
  }
  const printed = {
    done: plates.reduce((n, p) => n + p.done_copies * p.print_seconds, 0),
    total: plates.reduce((n, p) => n + p.copies * p.print_seconds, 0),
  }
  const share = (p: Progress) => (p.total > 0 ? p.done / p.total : 0)
  return share(printed) > share(pieces) ? printed : pieces
}

// Orders still to print. Web orders to confirm are hidden by the database.
export async function listWorkLoad(): Promise<WorkLoad> {
  const { data, error } = await supabase
    .from('orders')
    .select(
      'id, title, status, due_date, waiting_reason, flexible, urgent, pp_sand, pp_paint, print_size, print_hours, machine_group, customers(name), order_production_tasks(quantity_done, quantity_total, status), order_plates(copies, done_copies, print_seconds)',
    )
    .not('status', 'in', PRINTED)
    .order('due_date', { ascending: true })
  if (error) throw new Error(error.message)
  const progress: Record<string, Progress> = {}
  const orders = ((data ?? []) as unknown as Raw[]).map(
    ({ customers, order_production_tasks, order_plates, ...o }) => {
      progress[o.id] = progressOfOrder(
        order_production_tasks ?? [],
        order_plates ?? [],
      )
      return {
        ...o,
        print_hours: o.print_hours == null ? null : Number(o.print_hours),
        customer: customers?.name ?? 'Sin cliente',
        waitingPieces: order_production_tasks?.length
          ? order_production_tasks.some((t) => t.status === 'pending')
          : o.status !== 'printing',
      }
    },
  )
  return { orders, progress }
}
