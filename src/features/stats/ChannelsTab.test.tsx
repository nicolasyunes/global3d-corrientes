import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { loadMock } = vi.hoisted(() => ({ loadMock: vi.fn() }))
vi.mock('./channels.api', () => ({ loadChannelsData: loadMock }))

import ChannelsTab from './ChannelsTab'

const data = {
  sales: [
    {
      channel: 'local',
      voided_at: null,
      amount: 24000,
      sale_items: [
        {
          product_id: 'vaso',
          description: 'Vaso Boca',
          quantity: 1,
          unit_price: 24000,
        },
      ],
    },
    {
      channel: 'mercadolibre',
      voided_at: null,
      amount: 30000,
      sale_items: [
        {
          product_id: 'vaso',
          description: 'Vaso Boca',
          quantity: 1,
          unit_price: 30000,
        },
      ],
    },
  ],
  costs: new Map([['vaso', 10000]]),
  mlFee: { fee_pct: 13, fee_fixed: 0 },
}

describe('ChannelsTab', () => {
  beforeEach(() => {
    loadMock.mockReset()
  })

  it('muestra cada canal con lo facturado y lo que queda', async () => {
    loadMock.mockResolvedValue(data)
    render(<ChannelsTab />)
    expect(await screen.findByText('2 ventas')).toBeInTheDocument()
    expect(screen.getByText('Mercado Libre')).toBeInTheDocument()
    expect(screen.getByText('En el local')).toBeInTheDocument()
    // Local: 24.000 - 10.000. MercadoLibre: 30.000 - 10.000 - 13% = 16.100.
    expect(screen.getByText('$14.000')).toBeInTheDocument()
    expect(screen.getByText('$16.100')).toBeInTheDocument()
    expect(screen.getAllByText(/Más vendidos/)).toHaveLength(2)
  })

  it('cambiar de período vuelve a cargar', async () => {
    loadMock.mockResolvedValue({ sales: [], costs: new Map(), mlFee: null })
    render(<ChannelsTab />)
    expect(
      await screen.findByText('No hay ventas en este período.'),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Año' }))
    await waitFor(() => expect(loadMock).toHaveBeenCalledTimes(2))
  })

  it('avisa si no se pudo cargar', async () => {
    loadMock.mockRejectedValue(new Error('x'))
    render(<ChannelsTab />)
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })
})
