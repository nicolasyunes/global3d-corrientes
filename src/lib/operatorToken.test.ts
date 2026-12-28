import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  OPERATOR_EXPIRED_EVENT,
  operatorFetch,
  setOperatorToken,
} from './operatorToken'

const REST = 'https://x.supabase.co/rest/v1/rpc/create_sale'
const EDGE = 'https://x.supabase.co/functions/v1/correo-cotizar'

describe('operatorFetch', () => {
  const spy = vi.fn()
  beforeEach(() => {
    spy.mockReset().mockResolvedValue(new Response('{}', { status: 200 }))
    vi.stubGlobal('fetch', spy)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    setOperatorToken(null)
  })

  const sent = () => new Headers(spy.mock.calls[0][1]?.headers)

  it('manda el pase solo a la API de datos y conserva los encabezados', async () => {
    setOperatorToken('abc')
    await operatorFetch(REST, { headers: { apikey: 'k' } })
    expect(sent().get('x-operator-token')).toBe('abc')
    expect(sent().get('apikey')).toBe('k')

    spy.mockClear()
    await operatorFetch(EDGE, {})
    expect(sent().get('x-operator-token')).toBeNull()
  })

  it('avisa cuando la base rechaza el pase', async () => {
    setOperatorToken('abc')
    const onExpired = vi.fn()
    window.addEventListener(OPERATOR_EXPIRED_EVENT, onExpired)
    spy.mockResolvedValue(
      new Response(
        '{"message":"Poné tu PIN de nuevo (sesión de operador vencida)"}',
        { status: 400 },
      ),
    )
    const res = await operatorFetch(REST, {})
    expect(onExpired).toHaveBeenCalled()
    expect(await res.text()).toContain('vencida') // el cuerpo sigue legible
    window.removeEventListener(OPERATOR_EXPIRED_EVENT, onExpired)
  })
})
