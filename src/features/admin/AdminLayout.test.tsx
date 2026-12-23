import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AdminLayout from './AdminLayout'

const { useAuthMock, useOperatorMock } = vi.hoisted(() => ({
  useAuthMock: vi.fn(),
  useOperatorMock: vi.fn(),
}))

vi.mock('@/features/auth/useAuth', () => ({ useAuth: useAuthMock }))
vi.mock('@/features/operators/operator-context', () => ({
  useOperator: useOperatorMock,
}))

const agustina = {
  id: 'op-2',
  name: 'Agustina',
  initials: 'AG',
  color: '#0E7C66',
  role: 'operator',
  active: true,
  can_manage_products: false,
  created_at: '',
}

function operatorState(isAdmin: boolean, canManageProducts = isAdmin) {
  return {
    current: { ...agustina, role: isAdmin ? 'admin' : 'operator' },
    isAdmin,
    canManageProducts,
    lock: vi.fn(),
    byId: () => undefined,
  }
}

vi.mock('@/features/notices/notices.api', () => ({
  countOpenTasks: vi.fn().mockResolvedValue(3),
}))

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  useAuthMock.mockReturnValue({ signOut: vi.fn().mockResolvedValue(undefined) })
  useOperatorMock.mockReturnValue(operatorState(false))
})

function renderAdminLayout(path = '/admin/orders') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/admin" element={<AdminLayout />}>
          <Route path="orders" element={<div>Orders page</div>} />
          <Route path="conteo" element={<div>Conteo page</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

const sidebar = () =>
  within(screen.getByRole('complementary', { name: 'Navegación principal' }))
const moreToggle = () => sidebar().getByRole('button', { name: /Más/ })
const openMore = () => fireEvent.click(moreToggle())

describe('AdminLayout', () => {
  it('renders the navigation, the active person and the outlet', () => {
    renderAdminLayout()
    expect(screen.getAllByText('Hoy').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Taller').length).toBeGreaterThan(0)
    expect(screen.getByText('Agustina')).toBeInTheDocument()
    expect(screen.getByText('Orders page')).toBeInTheDocument()
  })

  it('signs the workshop account out only after confirming', () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false)
    renderAdminLayout()
    const button = screen.getByRole('button', {
      name: 'Cerrar sesión del taller',
    })
    fireEvent.click(button)
    expect(useAuthMock().signOut).not.toHaveBeenCalled()
    confirm.mockReturnValueOnce(true)
    fireEvent.click(button)
    expect(useAuthMock().signOut).toHaveBeenCalledTimes(1)
    confirm.mockRestore()
  })

  it('locks back to the person picker', () => {
    const state = operatorState(false)
    useOperatorMock.mockReturnValue(state)
    renderAdminLayout()
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar persona' }))
    expect(state.lock).toHaveBeenCalledTimes(1)
  })

  it('hides admin sections for regular operators', () => {
    renderAdminLayout()
    openMore()
    expect(screen.queryByText('Productos y stock')).not.toBeInTheDocument()
    expect(screen.queryByText('Personas')).not.toBeInTheDocument()
    expect(screen.queryByText('Números')).not.toBeInTheDocument()
    expect(screen.getByText('Conteo')).toBeInTheDocument()
  })

  it('shows admin sections for admins', () => {
    useOperatorMock.mockReturnValue(operatorState(true))
    renderAdminLayout()
    openMore()
    expect(screen.getByText('Productos y stock')).toBeInTheDocument()
    expect(screen.getByText('Personas')).toBeInTheDocument()
    expect(screen.getByText('Números')).toBeInTheDocument()
    expect(screen.getByText('Conteo')).toBeInTheDocument()
  })

  it('shows products, but not admin sections, to people allowed to load them', () => {
    useOperatorMock.mockReturnValue(operatorState(false, true))
    renderAdminLayout()
    openMore()
    expect(screen.getByText('Productos y stock')).toBeInTheDocument()
    expect(screen.queryByText('Personas')).not.toBeInTheDocument()
    expect(screen.queryByText('Números')).not.toBeInTheDocument()
  })

  it('hides products from people without the permission', () => {
    renderAdminLayout()
    expect(screen.queryByText('Productos y stock')).not.toBeInTheDocument()
  })

  it('keeps the everyday screens visible and folds the rest into "Más"', () => {
    useOperatorMock.mockReturnValue(operatorState(true))
    renderAdminLayout()
    for (const label of [
      'Hoy',
      'Semana',
      'Pedidos',
      'Taller',
      'Ventas',
      'Productos y stock',
      'Filamentos',
      'Calculadora',
    ])
      expect(sidebar().getByRole('link', { name: label })).toBeInTheDocument()
    expect(moreToggle()).toHaveAttribute('aria-expanded', 'false')
    expect(sidebar().queryByRole('link', { name: 'Ideas' })).toBeNull()
    openMore()
    expect(sidebar().getByRole('link', { name: 'Ideas' })).toBeInTheDocument()
  })

  it('remembers whether "Más" was left open', () => {
    const first = renderAdminLayout()
    openMore()
    first.unmount()
    renderAdminLayout()
    expect(moreToggle()).toHaveAttribute('aria-expanded', 'true')
  })

  it('opens "Más" by itself on one of its screens', () => {
    renderAdminLayout('/admin/conteo')
    expect(sidebar().getByRole('link', { name: 'Conteo' })).toBeInTheDocument()
  })

  it('shows pending tasks on "Más" while it is folded', async () => {
    renderAdminLayout()
    expect(await within(moreToggle()).findByText('3')).toBeInTheDocument()
    openMore()
    expect(within(moreToggle()).queryByText('3')).toBeNull()
  })
})
