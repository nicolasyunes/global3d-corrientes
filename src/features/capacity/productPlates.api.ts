import { supabase } from '@/lib/supabase'
import type { Database, Json } from '@/lib/database.types'
import { plateFilaments } from './plates'
import type { ProductPlate } from './productPlates'

type Row = Database['public']['Tables']['product_plates']['Row']

const toPlate = (row: Row): ProductPlate => ({
  id: row.id,
  saved: true,
  fileName: row.file_name,
  plateIndex: row.plate_index,
  copies: 1,
  doneCopies: 0,
  seconds: row.print_seconds,
  grams: Number(row.grams),
  printerModel: row.printer_model,
  filaments: plateFilaments(row.filaments),
  thumbnail: null,
  thumbnailPath: row.thumbnail_path,
  units: row.units_per_plate,
})

// Grouped by product; all of them, or only one product's.
export async function listProductPlates(
  productId?: string,
): Promise<Map<string, ProductPlate[]>> {
  let query = supabase.from('product_plates').select('*').order('position')
  if (productId) query = query.eq('product_id', productId)
  const { data, error } = await query
  if (error) throw new Error(error.message)
  const out = new Map<string, ProductPlate[]>()
  for (const row of data ?? [])
    out.set(row.product_id, [...(out.get(row.product_id) ?? []), toPlate(row)])
  return out
}

async function uploadThumbnail(plate: ProductPlate): Promise<string | null> {
  if (!plate.thumbnail) return plate.thumbnailPath
  const path = `productos/${plate.id}.png`
  const { error } = await supabase.storage
    .from('order-images')
    .upload(path, plate.thumbnail, { contentType: 'image/png' })
  // Without the photo the plate is still useful.
  return error ? null : path
}

// Leaves the product with exactly these plates. Pictures stay in storage:
// orders may be using them.
export async function saveProductPlates(
  productId: string,
  plates: readonly ProductPlate[],
  before: readonly ProductPlate[],
  operatorId: string | null,
): Promise<void> {
  const keep = new Set(plates.map((p) => p.id))
  const removed = before.filter((p) => !keep.has(p.id)).map((p) => p.id)
  if (removed.length) {
    const { error } = await supabase
      .from('product_plates')
      .delete()
      .in('id', removed)
    if (error) throw new Error(error.message)
  }
  const old = new Map(before.map((p) => [p.id, p]))
  for (const [position, p] of plates.entries()) {
    const filaments = p.filaments as unknown as Json
    if (p.saved) {
      if (old.get(p.id) === p) continue
      const { error } = await supabase
        .from('product_plates')
        .update({ units_per_plate: p.units, filaments })
        .eq('id', p.id)
      if (error) throw new Error(error.message)
      continue
    }
    // upsert: saving again after a half-done save must not fail.
    const { error } = await supabase.from('product_plates').upsert({
      id: p.id,
      product_id: productId,
      file_name: p.fileName,
      plate_index: p.plateIndex,
      position,
      units_per_plate: p.units,
      print_seconds: p.seconds,
      grams: Math.round(p.grams * 10) / 10,
      printer_model: p.printerModel,
      filaments,
      thumbnail_path: await uploadThumbnail(p),
      created_by: operatorId,
    })
    if (error) throw new Error(error.message)
  }
}
