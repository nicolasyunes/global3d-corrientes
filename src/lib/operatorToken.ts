// El pase de operador: lo entrega la base al poner el PIN y viaja en cada
// pedido a la API de datos. Spec: 2026-12-14-pase-de-operador-design.md
const KEY = 'g3d.operator.token'
export const OPERATOR_HEADER = 'x-operator-token'
export const OPERATOR_EXPIRED_EVENT = 'g3d:operator-expired'

export function getOperatorToken(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

export function setOperatorToken(token: string | null) {
  try {
    if (token) localStorage.setItem(KEY, token)
    else localStorage.removeItem(KEY)
  } catch {
    // Sin almacenamiento el pase no persiste: se vuelve a pedir el PIN.
  }
}

// Solo /rest/v1/: las edge functions no lo usan y CORS lo rechazaría.
export const operatorFetch: typeof fetch = async (input, init) => {
  const url = input instanceof Request ? input.url : String(input)
  const token = getOperatorToken()
  if (!token || !url.includes('/rest/v1/')) return fetch(input, init)

  const headers = new Headers(init?.headers)
  headers.set(OPERATOR_HEADER, token)
  const res = await fetch(input, { ...init, headers })
  if (res.status === 400) {
    const body = await res.clone().text()
    if (body.includes('sesión de operador vencida'))
      window.dispatchEvent(new Event(OPERATOR_EXPIRED_EVENT))
  }
  return res
}
