import { Link } from 'react-router-dom'
import { pesos } from '@/features/sales/sales'
import './cash.css'
import { splitOpenOrders, type OpenOrder } from './cash'

export interface CashOrdersProps {
  orders: readonly OpenOrder[]
}

// Señas que quedan (plata de pedidos sin entregar) y saldos por cobrar.
export default function CashOrders({ orders }: CashOrdersProps) {
  const s = splitOpenOrders(orders)
  return (
    <div className="cash-orders">
      <section aria-label="Señas que quedan">
        <h3>Señas que quedan</h3>
        <p className="cash-orders__total num">{pesos(s.depositsTotal)}</p>
        <p className="muted">Cobrado en pedidos que todavía no se entregaron</p>
        {s.deposits.length === 0 ? (
          <p className="muted">Ninguno.</p>
        ) : (
          <ul>
            {s.deposits.map((o) => (
              <li key={o.orderId}>
                <Link to={`/admin/orders/${o.orderId}`}>{o.title}</Link>
                <span className="num">{pesos(o.paid)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-label="Saldos por cobrar">
        <h3>Saldos por cobrar</h3>
        <p className="cash-orders__total num">{pesos(s.balancesTotal)}</p>
        <p className="muted">Lo que falta cobrar de pedidos abiertos o entregados</p>
        {s.balances.length === 0 ? (
          <p className="muted">Ninguno.</p>
        ) : (
          <ul>
            {s.balances.map((o) => (
              <li key={o.orderId}>
                <Link to={`/admin/orders/${o.orderId}`}>{o.title}</Link>
                <span className="num">{pesos(o.pendingBalance)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
