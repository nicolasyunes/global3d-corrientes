import { useSearchParams } from 'react-router-dom'
import CashTab from './CashTab'
import ChannelsTab from './ChannelsTab'
import SummaryTab from './SummaryTab'
import './stats.css'

const TABS = [
  { id: 'resumen', label: 'Resumen' },
  { id: 'canales', label: 'Por canal' },
  { id: 'caja', label: 'Caja y filamento' },
] as const

type TabId = (typeof TABS)[number]['id']

// Owner-only numbers. The tab lives in the URL (?tab=). Tabs unmount when you
// switch, so each one starts again from its default period.
export default function StatsPage() {
  const [params, setParams] = useSearchParams()
  const raw = params.get('tab')
  const tab: TabId = TABS.some((t) => t.id === raw) ? (raw as TabId) : 'resumen'

  return (
    <div className="st">
      <header className="st-head">
        <div>
          <p className="eyebrow">Control</p>
          <h1 className="page-title">Números</h1>
        </div>
        <div className="st-tabs" role="group" aria-label="Sección">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={tab === t.id}
              // Switching tab starts clean: the other tab's period means nothing here.
              onClick={() => setParams(t.id === 'resumen' ? {} : { tab: t.id })}
            >
              {t.label}
            </button>
          ))}
        </div>
      </header>
      {tab === 'resumen' && <SummaryTab />}
      {tab === 'canales' && <ChannelsTab />}
      {tab === 'caja' && <CashTab />}
    </div>
  )
}
