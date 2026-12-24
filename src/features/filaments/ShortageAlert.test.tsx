import { act, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { designLines } from './fixtures'
import ShortageAlert from './ShortageAlert'

const api = vi.hoisted(() => ({
  listLines: vi.fn(),
  listPendingPieces: vi.fn(),
}))
vi.mock('./filaments.api', () => ({ listLines: api.listLines }))
vi.mock('./projection.api', () => ({
  listPendingPieces: api.listPendingPieces,
}))

const piece = (color: string, units: number) => ({
  id: color,
  label: 'Cabeza',
  color,
  filamentColorId: null,
  units,
  grams: 100,
  orderId: 'o',
  customer: 'Ana',
  item: 'Vaso',
  due: '2026-12-28',
  urgent: false,
  waiting: false,
})

async function renderAlert() {
  render(
    <MemoryRouter>
      <ShortageAlert />
    </MemoryRouter>,
  )
  await act(async () => {})
}

describe('ShortageAlert', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    api.listLines.mockResolvedValue(designLines())
  })

  it('names what is missing and links to the projection', async () => {
    api.listPendingPieces.mockResolvedValue([piece('Azul', 200)])
    await renderAlert()
    expect(screen.getByRole('status')).toHaveTextContent(/Azul \(\d+\)/)
    expect(screen.getByRole('link')).toHaveAttribute(
      'href',
      '/admin/filamentos?vista=proyeccion',
    )
  })

  it('stays quiet when the stock is enough', async () => {
    api.listPendingPieces.mockResolvedValue([piece('Rojo', 1)])
    await renderAlert()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('stays quiet when it cannot load', async () => {
    api.listPendingPieces.mockRejectedValue(new Error('sin red'))
    await renderAlert()
    expect(screen.queryByRole('status')).toBeNull()
  })
})
