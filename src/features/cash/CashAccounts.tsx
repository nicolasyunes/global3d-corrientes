import { pesos } from '@/features/sales/sales'
import './cash.css'
import {
  ACCOUNT_METHODS,
  accountLabel,
  differenceTone,
  formatHour,
  type AccountMethod,
  type CashCount,
  type CashExpected,
} from './cash'

export interface CashAccountsProps {
  expected: Record<AccountMethod, CashExpected>
  last: Record<AccountMethod, CashCount | null>
  onCount: (method: AccountMethod) => void
}

// Una tarjeta por cuenta: lo que debería haber, desde qué corte y cómo cerró el último.
export default function CashAccounts({
  expected,
  last,
  onCount,
}: CashAccountsProps) {
  return (
    <section className="cash-accounts" aria-label="Cuentas">
      {ACCOUNT_METHODS.map((m) => {
        const label = accountLabel(m)
        const e = expected[m]
        const l = last[m]
        const tone = l ? differenceTone(l.difference) : null
        return (
          <article key={m} className="cash-account" aria-label={label}>
            <h3 className="cash-account__name">{label}</h3>
            {e.since ? (
              <>
                <p className="cash-account__amount num">{pesos(e.expected)}</p>
                <p className="muted">
                  {`debería haber · desde el corte de las ${formatHour(e.since, true)} (contado ${pesos(e.base)})`}
                </p>
              </>
            ) : (
              <p className="muted">Sin corte: contá la cuenta para empezar</p>
            )}
            {l && tone && (
              <p className={`cash-diff cash-diff--${tone}`}>
                {tone === 'ok'
                  ? 'Último corte: Justo'
                  : tone === 'short'
                    ? `Último corte: Faltan ${pesos(-l.difference)}`
                    : `Último corte: Sobran ${pesos(l.difference)}`}
              </p>
            )}
            <button
              type="button"
              className="btn btn--ghost"
              aria-label={`Hacer corte de ${label}`}
              onClick={() => onCount(m)}
            >
              Hacer corte
            </button>
          </article>
        )
      })}
    </section>
  )
}
