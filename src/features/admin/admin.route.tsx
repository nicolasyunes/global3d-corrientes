import { lazy, Suspense, type ReactNode } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '@/features/auth/AuthProvider'
import LoginPage from '@/features/auth/LoginPage'
import RecoveryRedirect from '@/features/auth/RecoveryRedirect'
import ResetPasswordPage from '@/features/auth/ResetPasswordPage'
import { ProtectedRoute } from '@/features/auth/ProtectedRoute'
import { OperatorProvider } from '@/features/operators/OperatorProvider'
import OperatorGate from '@/features/operators/OperatorGate'
import { useOperator } from '@/features/operators/operator-context'
import PeoplePage from '@/features/operators/PeoplePage'
import OrdersList from '@/features/orders/OrdersList'
import OrderProduction from '@/features/orders/OrderProduction'
import ProductForm from '@/features/products/ProductForm'
import ProductsList from '@/features/products/ProductsList'
import MovementsPage from '@/features/products/MovementsPage'
import BulkPricesPage from '@/features/products/BulkPricesPage'
import TodayPage from '@/features/production/TodayPage'
import WeekPage from '@/features/production/WeekPage'
import WorkshopPage from '@/features/production/WorkshopPage'
import CalculatorPage from '@/features/calculator/CalculatorPage'
import NoticesPage from '@/features/notices/NoticesPage'
import IdeasPage from '@/features/ideas/IdeasPage'
import FilamentsPage from '@/features/filaments/FilamentsPage'
import CountPage from '@/features/filaments/CountPage'
import ResourcesPage from '@/features/resources/ResourcesPage'
import SalesPage from '@/features/sales/SalesPage'
import AdminLayout from './AdminLayout'

// The QR and vectorizer libraries are only needed on this page: keep them out
// of the bundle every admin screen loads.
const ToolsPage = lazy(() => import('@/features/tools/ToolsPage'))
// El generador de QR pesa: las etiquetas se cargan aparte.
const LabelsPage = lazy(() => import('@/features/labels/LabelsPage'))
const MachinesPage = lazy(() => import('@/features/machines/MachinesPage'))
const StatsPage = lazy(() => import('@/features/stats/StatsPage'))
const ShippingPage = lazy(() => import('@/features/shipping/ShippingPage'))
const MercadoLibrePage = lazy(
  () => import('@/features/mercadolibre/MercadoLibrePage'),
)

// Productos: admin o quien tenga la carga habilitada en Personas.
function ProductsAccess({ children }: { children: ReactNode }) {
  const { canManageProducts } = useOperator()
  return canManageProducts ? (
    <>{children}</>
  ) : (
    <Navigate to="/admin/hoy" replace />
  )
}

function OperatorAdminOnly({ children }: { children: ReactNode }) {
  const { isAdmin } = useOperator()
  return isAdmin ? <>{children}</> : <Navigate to="/admin/hoy" replace />
}

// Two gates: the workshop Supabase session (ProtectedRoute → /admin/login),
// then who is working (OperatorGate → profile + PIN).
export function Component() {
  return (
    <AuthProvider>
      <RecoveryRedirect />
      <Routes>
        <Route path="login" element={<LoginPage />} />
        <Route path="nueva-clave" element={<ResetPasswordPage />} />
        <Route
          element={
            <ProtectedRoute>
              <OperatorProvider>
                <OperatorGate>
                  <AdminLayout />
                </OperatorGate>
              </OperatorProvider>
            </ProtectedRoute>
          }
        >
          <Route path="hoy" element={<TodayPage />} />
          <Route path="semana" element={<WeekPage />} />
          <Route path="taller" element={<WorkshopPage />} />
          <Route
            path="imprimir"
            element={<Navigate to="/admin/taller" replace />}
          />
          <Route
            path="maquinas"
            element={
              <Suspense fallback={null}>
                <MachinesPage />
              </Suspense>
            }
          />
          <Route path="avisos" element={<NoticesPage />} />
          <Route path="ideas" element={<IdeasPage />} />
          <Route path="recursos" element={<ResourcesPage />} />
          <Route
            path="herramientas"
            element={
              <Suspense fallback={null}>
                <ToolsPage />
              </Suspense>
            }
          />
          <Route path="filamentos" element={<FilamentsPage />} />
          <Route path="conteo" element={<CountPage />} />
          <Route path="orders" element={<OrdersList />} />
          <Route path="orders/:id" element={<OrderProduction />} />
          <Route path="ventas" element={<SalesPage />} />
          <Route
            path="ventas-pedidos"
            element={<Navigate to="/admin/ventas" replace />}
          />
          <Route
            path="mercadolibre"
            element={
              <Suspense fallback={null}>
                <MercadoLibrePage />
              </Suspense>
            }
          />
          <Route path="calculadora" element={<CalculatorPage />} />
          <Route
            path="envios"
            element={
              <Suspense fallback={null}>
                <ShippingPage />
              </Suspense>
            }
          />
          <Route
            path="productos"
            element={
              <ProductsAccess>
                <ProductsList />
              </ProductsAccess>
            }
          />
          <Route
            path="productos/nuevo"
            element={
              <ProductsAccess>
                <ProductForm />
              </ProductsAccess>
            }
          />
          <Route
            path="productos/etiquetas"
            element={
              <ProductsAccess>
                <Suspense fallback={null}>
                  <LabelsPage />
                </Suspense>
              </ProductsAccess>
            }
          />
          <Route
            path="productos/precios"
            element={
              <OperatorAdminOnly>
                <BulkPricesPage />
              </OperatorAdminOnly>
            }
          />
          <Route
            path="productos/movimientos"
            element={
              <OperatorAdminOnly>
                <MovementsPage />
              </OperatorAdminOnly>
            }
          />
          <Route
            path="productos/:id"
            element={
              <ProductsAccess>
                <ProductForm />
              </ProductsAccess>
            }
          />
          <Route
            path="estadisticas"
            element={
              <OperatorAdminOnly>
                <Suspense fallback={null}>
                  <StatsPage />
                </Suspense>
              </OperatorAdminOnly>
            }
          />
          <Route
            path="personas"
            element={
              <OperatorAdminOnly>
                <PeoplePage />
              </OperatorAdminOnly>
            }
          />
          <Route path="*" element={<Navigate to="/admin/hoy" replace />} />
        </Route>
      </Routes>
    </AuthProvider>
  )
}
