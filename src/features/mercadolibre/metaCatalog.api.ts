import type { SupabaseClient } from '@supabase/supabase-js'
import { env } from '@/lib/env'
import { supabase } from '@/lib/supabase'

// gestor_config todavía no está en database.types.ts: se consulta sin tipar.
const db = supabase as unknown as SupabaseClient

// Dirección de la lista de productos para Meta (con la clave que valida la función).
export async function loadFeedUrl(): Promise<string | null> {
  const { data, error } = await db
    .from('gestor_config')
    .select('value')
    .eq('key', 'meta_feed')
    .maybeSingle()
  if (error) throw new Error(error.message)
  const token = (data?.value as { token?: string } | null)?.token
  return token
    ? `${env.supabaseUrl}/functions/v1/meta-feed?k=${encodeURIComponent(token)}`
    : null
}
