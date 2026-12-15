import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  canManageProducts,
  listOperators,
  operatorLogin,
  operatorLogout,
  operatorTouch,
  type Operator,
} from './operators.api'
import {
  OPERATOR_EXPIRED_EVENT,
  getOperatorToken,
  setOperatorToken,
} from '@/lib/operatorToken'
import { OperatorContext, type OperatorContextValue } from './operator-context'

const STORAGE_KEY = 'g3d.operator'
const IDLE_LOCK_MS = 30 * 60 * 1000
// El pase vence en la base a los 30 min: se renueva como mucho cada 5.
const TOUCH_EVERY_MS = 5 * 60 * 1000

function readStored(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

function writeStored(id: string | null) {
  try {
    if (id) localStorage.setItem(STORAGE_KEY, id)
    else localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Private mode / blocked storage: the operator just re-picks next load.
  }
}

// "Who is at the workshop": the whole team shares one Supabase session, so the
// person acting is picked here (with a PIN) and stamped on every write.
export function OperatorProvider({ children }: { children: ReactNode }) {
  const [operators, setOperators] = useState<Operator[]>([])
  // Sin pase no hay operador, aunque haya quedado elegido.
  const [currentId, setCurrentId] = useState<string | null>(() =>
    getOperatorToken() ? readStored() : null,
  )
  const lastTouch = useRef(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      setOperators(await listOperators())
      setError(null)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudieron cargar las personas.',
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const lock = useCallback(() => {
    setCurrentId(null)
    writeStored(null)
    const token = getOperatorToken()
    if (!token) return
    // El pase se borra del navegador después de avisar a la base, que lo lee
    // del encabezado.
    void operatorLogout()
      .catch(() => {})
      .finally(() => {
        if (getOperatorToken() === token) setOperatorToken(null)
      })
  }, [])

  useEffect(() => {
    window.addEventListener(OPERATOR_EXPIRED_EVENT, lock)
    return () => window.removeEventListener(OPERATOR_EXPIRED_EVENT, lock)
  }, [lock])

  // Otra pestaña cambió de persona: el pase es compartido, se sigue a esa.
  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) setCurrentId(e.newValue)
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  // Idle lock: after 30 min without interaction, ask for the PIN again (never
  // the workshop password).
  useEffect(() => {
    if (!currentId) return
    let timer = setTimeout(lock, IDLE_LOCK_MS)
    const touch = () => {
      if (Date.now() - lastTouch.current < TOUCH_EVERY_MS) return
      lastTouch.current = Date.now()
      operatorTouch()
        .then((ok) => {
          if (!ok) lock()
        })
        .catch(() => {
          lastTouch.current = 0 // sin conexión: se reintenta
        })
    }
    touch()
    const reset = () => {
      clearTimeout(timer)
      timer = setTimeout(lock, IDLE_LOCK_MS)
      touch()
    }
    const events = ['pointerdown', 'keydown'] as const
    events.forEach((e) => window.addEventListener(e, reset))
    return () => {
      clearTimeout(timer)
      events.forEach((e) => window.removeEventListener(e, reset))
    }
  }, [currentId, lock])

  const select = useCallback(async (id: string, pin: string) => {
    const token = await operatorLogin(id, pin)
    if (!token) return false
    setOperatorToken(token)
    lastTouch.current = Date.now()
    setCurrentId(id)
    writeStored(id)
    return true
  }, [])

  const value = useMemo<OperatorContextValue>(() => {
    const current = operators.find((o) => o.id === currentId) ?? null
    return {
      operators,
      current,
      loading,
      error,
      isAdmin: current?.role === 'admin',
      canManageProducts: canManageProducts(current),
      select,
      lock,
      refresh,
      byId: (id) => (id ? operators.find((o) => o.id === id) : undefined),
    }
  }, [operators, currentId, loading, error, select, lock, refresh])

  return (
    <OperatorContext.Provider value={value}>
      {children}
    </OperatorContext.Provider>
  )
}
