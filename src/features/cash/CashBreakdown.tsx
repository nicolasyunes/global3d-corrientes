import { pesos } from '@/features/sales/sales'
import './cash.css'
import {
  METHOD_BUCKETS,
  breakdownByKind,
  outflowsByMethod,
  type CashEntry,
  type CashMovement,
} from './cash'

export interface CashBreakdownProps {
  entries: readonly CashEntry[]
  movements: readonly CashMovement[]
}

// Cobrado del período: tipo (seña, saldo, mostrador, filamento) × medio.
export default function CashBreakdown({
  entries,
  movements,
}: CashBreakdownProps) {
  const b = breakdownByKind(entries)
  const out = outflowsByMethod(movements)
  const outTotal = METHOD_BUCKETS.reduce((s, m) => s + out[m.key], 0)
  return (
    <div className="cash-table-wrap">
      <table className="cash-table" aria-label="Cobrado por tipo y medio">
        <thead>
          <tr>
            <th scope="col">Cobrado</th>
            {METHOD_BUCKETS.map((m) => (
              <th key={m.key} scope="col">
                {m.label}
              </th>
            ))}
            <th scope="col">Total</th>
          </tr>
        </thead>
        <tbody>
          {b.rows.map((r) => (
            <tr key={r.key}>
              <th scope="row">{r.label}</th>
              {METHOD_BUCKETS.map((m) => (
                <td key={m.key} className="num">
                  {pesos(r.byMethod[m.key])}
                </td>
              ))}
              <td className="num">{pesos(r.total)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            {METHOD_BUCKETS.map((m) => (
              <td key={m.key} className="num">
                {pesos(b.totals[m.key])}
              </td>
            ))}
            <td className="num">{pesos(b.total)}</td>
          </tr>
          <tr>
            <th scope="row">Salidas</th>
            {METHOD_BUCKETS.map((m) => (
              <td key={m.key} className="num">
                {pesos(out[m.key])}
              </td>
            ))}
            <td className="num">{pesos(outTotal)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
}
