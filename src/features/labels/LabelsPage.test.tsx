import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/features/mercadolibre/ml.api', () => ({
  listFamilies: vi.fn().mockResolvedValue([
    {
      id: 'f1',
      name: 'Vaso camiseta',
      slug: 'vaso-camiseta',
      shop_family_products: [
        { position: 0, products: { id: 'a', name: 'Vaso Boca', active: true } },
        {
          position: 1,
          products: { id: 'b', name: 'Vaso Pausado', active: false },
        },
        {
          position: 2,
          products: { id: 'c', name: 'Vaso Sin Precio', active: true },
        },
      ],
    },
  ]),
  listProductPrices: vi.fn().mockResolvedValue([
    { product_id: 'a', price_efectivo: 22000 },
    { product_id: 'b', price_efectivo: 22000 },
    { product_id: 'c', price_efectivo: 0 },
  ]),
}))

import LabelsPage from './LabelsPage'

describe('LabelsPage', () => {
  it('lista solo lo activo y con precio; imprime lo elegido con precio y QR', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined)
    render(
      <MemoryRouter>
        <LabelsPage />
      </MemoryRouter>,
    )
    expect(await screen.findByText('Vaso Boca')).toBeInTheDocument()
    expect(screen.queryByText('Vaso Pausado')).toBeNull()
    expect(screen.queryByText('Vaso Sin Precio')).toBeNull()

    expect(screen.getByRole('button', { name: 'Imprimir' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Etiquetas de Vaso Boca'), {
      target: { value: '3' },
    })
    const btn = screen.getByRole('button', { name: 'Imprimir 3 etiquetas' })
    expect(
      screen.getAllByRole('img', { name: 'Código QR del producto' }),
    ).toHaveLength(3)
    expect(screen.getAllByText('$22.000').length).toBeGreaterThanOrEqual(3)
    fireEvent.click(btn)
    expect(print).toHaveBeenCalledTimes(1)
    print.mockRestore()
  })

  it('para rollo pide una página del tamaño de la etiqueta', async () => {
    const { container } = render(
      <MemoryRouter>
        <LabelsPage />
      </MemoryRouter>,
    )
    await screen.findByText('Vaso Boca')
    fireEvent.change(screen.getByLabelText('Tipo de papel'), {
      target: { value: 'rollo' },
    })
    fireEvent.change(screen.getByLabelText('Tamaño de la etiqueta'), {
      target: { value: '60x40' },
    })
    expect(container.querySelector('style')?.textContent).toContain(
      'size: 60mm 40mm',
    )
  })
})
