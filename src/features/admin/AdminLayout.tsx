import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import Icon, { type IconName } from '@/components/Icon'
import { useAuth } from '@/features/auth/useAuth'
import { useOperator } from '@/features/operators/operator-context'
import { countOpenTasks } from '@/features/notices/notices.api'
import { useOrderModal } from '@/features/orders/order-modal-context'
import { OrderModalProvider } from '@/features/orders/OrderModalProvider'
import { WebOrdersAlert } from '@/features/orders/WebOrdersAlert'
import './shell.css'

function NewOrderFab() {
  const { openNew } = useOrderModal()
  return (
    <button
      type="button"
      className="shell-fab"
      aria-label="Nuevo pedido"
      onClick={openNew}
    >
      <Icon name="plus" size={26} />
    </button>
  )
}

interface NavItem {
  to: string
  label: string
  short?: string
  icon: IconName
  adminOnly?: boolean
  // Admin o quien tenga la carga de productos habilitada.
  productsOnly?: boolean
  // Sidebar only; on the phone it lives in "Más".
  sideOnly?: boolean
}

// Lo de todos los días, siempre a la vista.
const MAIN: NavItem[] = [
  { to: '/admin/hoy', label: 'Hoy', icon: 'home' },
  { to: '/admin/semana', label: 'Semana', icon: 'calendar' },
  { to: '/admin/orders', label: 'Pedidos', icon: 'box' },
  { to: '/admin/taller', label: 'Taller', icon: 'printer' },
  {
    to: '/admin/maquinas',
    label: 'Máquinas',
    icon: 'cube',
    sideOnly: true,
  },
  { to: '/admin/ventas', label: 'Ventas', icon: 'receipt', sideOnly: true },
  {
    to: '/admin/productos',
    label: 'Productos y stock',
    icon: 'layers',
    productsOnly: true,
    sideOnly: true,
  },
  {
    to: '/admin/filamentos',
    label: 'Filamentos',
    icon: 'spool',
    sideOnly: true,
  },
  {
    to: '/admin/calculadora',
    label: 'Calculadora',
    icon: 'calc',
    sideOnly: true,
  },
]

// El resto queda plegado en "Más" para no estorbar.
const MORE: NavItem[] = [
  { to: '/admin/avisos', label: 'Avisos y tareas', icon: 'check' },
  { to: '/admin/ideas', label: 'Ideas', icon: 'bulb' },
  { to: '/admin/recursos', label: 'Recursos', icon: 'globe' },
  { to: '/admin/herramientas', label: 'Herramientas', icon: 'wrench' },
  { to: '/admin/mercadolibre', label: 'MercadoLibre', icon: 'cart' },
  { to: '/admin/envios', label: 'Cotizar envío', icon: 'pin' },
  { to: '/admin/conteo', label: 'Conteo', icon: 'list' },
  {
    to: '/admin/estadisticas',
    label: 'Números',
    icon: 'spark',
    adminOnly: true,
  },
  { to: '/admin/personas', label: 'Personas', icon: 'users', adminOnly: true },
]

const MORE_KEY = 'g3d.nav.more'

function navClass({ isActive }: { isActive: boolean }) {
  return `shell-nav__link${isActive ? ' is-active' : ''}`
}

export default function AdminLayout() {
  const { signOut } = useAuth()

  // Signing the workshop account out means typing its email and password
  // again on this device; switching person only needs a PIN.
  function confirmSignOut() {
    if (
      window.confirm(
        'Vas a cerrar la cuenta del taller en este dispositivo. Para volver a entrar vas a necesitar el email y la contraseña (no solo el PIN).\n\nSi solo querés cambiar de persona, usá "Cambiar persona".\n\n¿Cerrar igual?',
      )
    )
      void signOut()
  }
  const { current, isAdmin, canManageProducts, lock } = useOperator()
  const [moreOpen, setMoreOpen] = useState(false)
  const location = useLocation()
  const allowed = (item: NavItem) =>
    item.productsOnly ? canManageProducts : !item.adminOnly || isAdmin
  const main = MAIN.filter(allowed)
  const more = MORE.filter(allowed)
  const insideMore = MORE.some(
    (item) =>
      location.pathname === item.to ||
      location.pathname.startsWith(`${item.to}/`),
  )
  const [expanded, setExpanded] = useState(
    () => insideMore || localStorage.getItem(MORE_KEY) === '1',
  )
  // Solo se recuerda lo que la persona elige, no la apertura automática.
  function toggleExpanded() {
    localStorage.setItem(MORE_KEY, expanded ? '0' : '1')
    setExpanded(!expanded)
  }
  const [pendingTasks, setPendingTasks] = useState(0)

  useEffect(() => setMoreOpen(false), [location.pathname])
  useEffect(() => {
    if (insideMore) setExpanded(true)
  }, [location.pathname, insideMore])
  useEffect(() => {
    void countOpenTasks().then(setPendingTasks)
  }, [location.pathname])

  const counts: Record<string, number> = {
    '/admin/avisos': pendingTasks,
  }
  const badge = (item: NavItem) =>
    counts[item.to] > 0 ? (
      <span className="shell-nav__badge">{counts[item.to]}</span>
    ) : null
  const pendingBadge =
    pendingTasks > 0 ? (
      <span className="shell-nav__badge">{pendingTasks}</span>
    ) : null

  return (
    <OrderModalProvider>
      <div className="shell">
        <aside className="shell-side" aria-label="Navegación principal">
          <Link to="/admin/hoy" className="brand shell-side__brand">
            <span className="brand__cube">
              <Icon name="box" size={18} />
            </span>
            Global<span className="brand__accent">3D</span>
          </Link>
          <nav className="shell-nav">
            {main.map((item) => (
              <NavLink key={item.to} to={item.to} className={navClass}>
                <Icon name={item.icon} />
                {item.label}
              </NavLink>
            ))}
            <button
              type="button"
              className="shell-nav__link shell-nav__toggle"
              aria-expanded={expanded}
              onClick={toggleExpanded}
            >
              <Icon name="list" />
              Más
              {!expanded && pendingBadge}
              <span className="shell-nav__caret" aria-hidden="true" />
            </button>
            {expanded &&
              more.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={(state) => `${navClass(state)} shell-nav__sub`}
                >
                  <Icon name={item.icon} />
                  {item.label}
                  {badge(item)}
                </NavLink>
              ))}
          </nav>
          <div className="shell-me">
            <span className="avatar" style={{ background: current?.color }}>
              {current?.initials}
            </span>
            <div className="shell-me__who">
              <strong>{current?.name}</strong>
              <button type="button" onClick={lock}>
                Cambiar persona
              </button>
            </div>
            <button
              type="button"
              className="icon-btn shell-me__out"
              aria-label="Cerrar sesión del taller"
              title="Cerrar sesión del taller"
              onClick={confirmSignOut}
            >
              <Icon name="logout" />
            </button>
          </div>
        </aside>

        <div className="shell-main">
          <Outlet />
        </div>

        <NewOrderFab />
        <WebOrdersAlert />

        <nav className="shell-bottom" aria-label="Navegación">
          {main
            .filter((item) => !item.sideOnly)
            .map((item) => (
              <NavLink key={item.to} to={item.to} className={navClass}>
                <Icon name={item.icon} />
                {item.short ?? item.label}
              </NavLink>
            ))}
          <button
            type="button"
            className={`shell-nav__link${moreOpen ? ' is-active' : ''}`}
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen((v) => !v)}
          >
            <span
              className="avatar avatar--sm"
              style={{ background: current?.color }}
            >
              {current?.initials}
            </span>
            Más
            {pendingBadge}
          </button>
        </nav>

        {moreOpen && (
          <div className="shell-more" role="dialog" aria-label="Más opciones">
            <button
              type="button"
              className="shell-more__scrim"
              aria-label="Cerrar"
              onClick={() => setMoreOpen(false)}
            />
            <div className="shell-more__panel">
              {[...main.filter((item) => item.sideOnly), ...more].map(
                (item) => (
                  <NavLink key={item.to} to={item.to} className={navClass}>
                    <Icon name={item.icon} />
                    {item.label}
                    {badge(item)}
                  </NavLink>
                ),
              )}
              <button type="button" className="shell-nav__link" onClick={lock}>
                <Icon name="users" />
                Cambiar persona ({current?.name})
              </button>
              <button
                type="button"
                className="shell-nav__link"
                onClick={confirmSignOut}
              >
                <Icon name="logout" />
                Cerrar sesión del taller
              </button>
            </div>
          </div>
        )}
      </div>
    </OrderModalProvider>
  )
}
