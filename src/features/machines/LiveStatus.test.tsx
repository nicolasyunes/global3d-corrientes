import { render } from '@testing-library/react'
import { expect, it } from 'vitest'
import LiveStatus from './LiveStatus'

const live = {
  printer_id: 'p',
  state: 'printing',
  file_name: 'vaso',
  progress: 42,
  remaining_seconds: 3600,
  updated_at: new Date().toISOString(),
}

it('muestra el avance y, si el dato es viejo, sin señal', () => {
  const fresh = render(<LiveStatus live={live} />)
  expect(fresh.container).toHaveTextContent('imprimiendo · 42% · faltan 1 h')
  fresh.unmount()
  const old = render(
    <LiveStatus live={{ ...live, updated_at: '2020-01-01T00:00:00Z' }} />,
  )
  expect(old.container).toHaveTextContent('sin señal')
  expect(old.container).not.toHaveTextContent('42%')
})
