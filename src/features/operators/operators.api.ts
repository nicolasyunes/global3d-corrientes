import { supabase } from '@/lib/supabase'
import type { Database } from '@/lib/database.types'

export type Operator = Database['public']['Tables']['operators']['Row']

export interface NewOperator {
  name: string
  initials: string
  color: string
  role: 'admin' | 'operator'
  pin: string
}

export async function listOperators(): Promise<Operator[]> {
  const { data, error } = await supabase
    .from('operators')
    .select(
      'id, name, initials, color, role, active, can_manage_products, created_at',
    )
    .eq('active', true)
    .order('created_at', { ascending: true })
  if (error) throw error
  return data ?? []
}

// Verifica el PIN y devuelve el pase de operador; null si el PIN está mal.
export async function operatorLogin(
  id: string,
  pin: string,
): Promise<string | null> {
  const { data, error } = await supabase.rpc('operator_login', {
    p_operator: id,
    p_pin: pin,
  })
  if (error) throw error
  const res = data as {
    ok: boolean
    token?: string
    locked_seconds?: number | null
  }
  if (res.ok && res.token) return res.token
  if (res.locked_seconds) {
    const min = Math.ceil(res.locked_seconds / 60)
    throw new Error(`Demasiados intentos. Probá en ${min} min.`)
  }
  return null
}

// Renueva el pase mientras se usa la app; false si ya no vale.
export async function operatorTouch(): Promise<boolean> {
  const { data, error } = await supabase.rpc('operator_touch')
  if (error) throw error
  return data === true
}

export async function operatorLogout(): Promise<void> {
  const { error } = await supabase.rpc('operator_logout')
  if (error) throw error
}

export async function createOperator(
  input: NewOperator,
  admin?: { id: string; pin: string },
): Promise<string> {
  const { data, error } = await supabase.rpc('create_operator', {
    p_name: input.name,
    p_initials: input.initials,
    p_color: input.color,
    p_role: input.role,
    p_pin: input.pin,
    p_admin: admin?.id ?? null,
    p_admin_pin: admin?.pin ?? null,
  })
  if (error) throw error
  return data
}

export async function setOperatorPin(
  operatorId: string,
  newPin: string,
  admin: { id: string; pin: string },
): Promise<void> {
  const { error } = await supabase.rpc('set_operator_pin', {
    p_operator: operatorId,
    p_new_pin: newPin,
    p_admin: admin.id,
    p_admin_pin: admin.pin,
  })
  if (error) throw error
}

export function initialsFrom(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return ''
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

// Habilita o quita a una persona la carga de productos (los admin siempre
// pueden). Lo confirma un administrador con su PIN.
export async function setOperatorProducts(
  operatorId: string,
  value: boolean,
  admin: { id: string; pin: string },
): Promise<void> {
  const { error } = await supabase.rpc('set_operator_products', {
    p_operator: operatorId,
    p_value: value,
    p_admin: admin.id,
    p_admin_pin: admin.pin,
  })
  if (error) throw error
}

export function canManageProducts(op: Operator | null | undefined): boolean {
  return !!op && (op.role === 'admin' || op.can_manage_products === true)
}
