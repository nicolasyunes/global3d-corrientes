import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { loadMock, operator } = vi.hoisted(() => ({
  loadMock: vi.fn(),
  operator: { isAdmin: true },
}))

vi.mock('./metaCatalog.api', () => ({ loadFeedUrl: loadMock }))
vi.mock('@/features/operators/operator-context', () => ({
  useOperator: () => operator,
}))

import MetaCatalogTab from './MetaCatalogTab'

beforeEach(() => {
  loadMock.mockReset()
  operator.isAdmin = true
})

describe('MetaCatalogTab', () => {
  it('el admin ve la dirección y la copia', async () => {
    loadMock.mockResolvedValue(
      'https://x.supabase.co/functions/v1/meta-feed?k=abc',
    )
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { clipboard: { writeText } })
    render(<MetaCatalogTab />)
    const input = (await screen.findByLabelText(
      'Dirección de la lista',
    )) as HTMLInputElement
    await waitFor(() => expect(input.value).toContain('meta-feed?k=abc'))
    fireEvent.click(screen.getByRole('button', { name: 'Copiar' }))
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(
        'https://x.supabase.co/functions/v1/meta-feed?k=abc',
      ),
    )
    expect(
      await screen.findByRole('button', { name: 'Copiada' }),
    ).toBeInTheDocument()
    expect(screen.getByText(/aparecer repetidos/)).toBeInTheDocument()
  })

  it('quien no es admin no ve la dirección ni la pide', () => {
    operator.isAdmin = false
    render(<MetaCatalogTab />)
    expect(
      screen.getByText('Solo el admin ve la dirección de la lista.'),
    ).toBeInTheDocument()
    expect(screen.queryByLabelText('Dirección de la lista')).toBeNull()
    expect(loadMock).not.toHaveBeenCalled()
  })

  it('si falla la lectura avisa', async () => {
    loadMock.mockRejectedValue(new Error('x'))
    render(<MetaCatalogTab />)
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })
})
