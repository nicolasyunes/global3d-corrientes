import { supabase } from '@/lib/supabase'
import type { Database, Json } from '@/lib/database.types'
import { listPieces } from '@/features/production/production.api'
import { setPieceGrams } from '@/features/filaments/projection.api'
import { plateFilaments, type PlateDraft } from './plates'

export type PlateRow = Database['public']['Tables']['order_plates']['Row']

export function toPlate(row: PlateRow): PlateDraft {
  return {
    id: row.id,
    saved: true,
    fileName: row.file_name,
    plateIndex: row.plate_index,
    copies: row.copies,
    doneCopies: row.done_copies,
    seconds: row.print_seconds,
    grams: Number(row.grams),
    printerModel: row.printer_model,
    filaments: plateFilaments(row.filaments),
    thumbnail: null,
    thumbnailPath: row.thumbnail_path,
  }
}

export async function listPlates(orderId: string): Promise<PlateDraft[]> {
  const { data, error } = await supabase
    .from('order_plates')
    .select('*')
    .eq('order_id', orderId)
    .order('position', { ascending: true })
  if (error) throw new Error(error.message)
  return (data ?? []).map(toPlate)
}

async function uploadThumbnail(
  orderId: string,
  plate: PlateDraft,
): Promise<string | null> {
  if (!plate.thumbnail) return plate.thumbnailPath
  const path = `${orderId}/placas/${plate.id}.png`
  const { error } = await supabase.storage
    .from('order-images')
    .upload(path, plate.thumbnail, { contentType: 'image/png' })
  // Without the photo the plate is still useful.
  return error ? null : path
}

// Leaves the order with exactly these plates. Pictures stay in storage: a
// duplicated order may share them.
export async function savePlates(
  orderId: string,
  plates: readonly PlateDraft[],
  before: readonly PlateDraft[],
  operatorId: string | null,
): Promise<void> {
  const keep = new Set(plates.map((p) => p.id))
  const removed = before.filter((p) => p.saved && !keep.has(p.id))
  if (removed.length) {
    const { error } = await supabase
      .from('order_plates')
      .delete()
      .in(
        'id',
        removed.map((p) => p.id),
      )
    if (error) throw new Error(error.message)
  }
  const old = new Map(before.map((p) => [p.id, p]))
  for (const [position, p] of plates.entries()) {
    const filaments = p.filaments as unknown as Json
    if (p.saved) {
      if (old.get(p.id) === p) continue
      const { error } = await supabase
        .from('order_plates')
        .update({ copies: p.copies, filaments })
        .eq('id', p.id)
      if (error) throw new Error(error.message)
      continue
    }
    const { error } = await supabase.from('order_plates').insert({
      id: p.id,
      order_id: orderId,
      file_name: p.fileName,
      plate_index: p.plateIndex,
      position,
      copies: p.copies,
      print_seconds: p.seconds,
      grams: Math.round(p.grams * 10) / 10,
      printer_model: p.printerModel,
      filaments,
      thumbnail_path: await uploadThumbnail(orderId, p),
      created_by: operatorId,
    })
    if (error) throw new Error(error.message)
  }
}

// "Recordar el peso": the file's grams split among the units of the only
// piece of the order.
export async function rememberPieceGrams(
  orderId: string,
  plates: readonly PlateDraft[],
  operatorId: string | null,
): Promise<void> {
  const pieces = await listPieces(orderId)
  if (pieces.length !== 1) throw new Error('el pedido tiene varias piezas.')
  const total = plates.reduce((n, p) => n + p.grams * p.copies, 0)
  const perUnit = Math.round((total / pieces[0].quantity_total) * 10) / 10
  if (perUnit > 0) await setPieceGrams(pieces[0].id, perUnit, operatorId)
}

// For "Duplicar pedido": the same plates, nothing printed yet.
export async function copyPlates(
  fromOrder: string,
  toOrder: string,
  operatorId: string | null,
): Promise<void> {
  const plates = await listPlates(fromOrder)
  await savePlates(
    toOrder,
    plates.map((p) => ({ ...p, id: crypto.randomUUID(), saved: false })),
    [],
    operatorId,
  )
}
