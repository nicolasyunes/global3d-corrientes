import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { createMock, uploadMock, updateMock, loadDraftMock } = vi.hoisted(
  () => ({
    createMock: vi.fn(),
    uploadMock: vi.fn(),
    updateMock: vi.fn(),
    loadDraftMock: vi.fn(),
  }),
)

const { loadMock, configMock, listPlatesMock, savePlatesMock } = vi.hoisted(
  () => ({
    loadMock: vi.fn(),
    configMock: vi.fn(),
    listPlatesMock: vi.fn(),
    savePlatesMock: vi.fn(),
  }),
)
vi.mock('@/features/capacity/capacity.api', () => ({
  getWorkshopConfig: configMock,
  listWorkLoad: loadMock,
}))
vi.mock('@/features/capacity/plates.api', () => ({
  listPlates: listPlatesMock,
  savePlates: savePlatesMock,
  rememberPieceGrams: vi.fn(),
}))
vi.mock('@/features/filaments/projection.api', () => ({
  listPendingPieces: vi.fn().mockResolvedValue([]),
}))
vi.mock('@/features/filaments/filaments.api', () => ({
  listLines: vi.fn().mockResolvedValue([]),
}))

vi.mock('./orderSave.api', () => ({
  createOrderFromDraft: createMock,
  updateOrderFromDraft: updateMock,
  loadDraft: loadDraftMock,
  listProductSuggestions: vi.fn().mockResolvedValue([]),
  searchCustomers: vi.fn().mockResolvedValue([]),
}))
vi.mock('./orderImages.api', async () => {
  const actual =
    await vi.importActual<typeof import('./orderImages.api')>(
      './orderImages.api',
    )
  return {
    ...actual,
    uploadOrderImage: uploadMock,
    listOrderImages: vi.fn().mockResolvedValue([]),
    deleteOrderImage: vi.fn(),
    publicImageUrl: (p: string) => `https://files/${p}`,
  }
})
const { templatesMock } = vi.hoisted(() => ({ templatesMock: vi.fn() }))
vi.mock('@/features/products/products.api', () => ({
  listProductTemplates: templatesMock,
}))
const productPlatesMock = vi.hoisted(() => vi.fn())
vi.mock('@/features/capacity/productPlates.api', () => ({
  listProductPlates: productPlatesMock,
}))
vi.mock('@/features/operators/operator-context', () => ({
  useOperator: () => ({ current: { id: 'op-1' } }),
}))

import { DEFAULT_CONFIG } from '@/features/capacity/capacity'
import OrderModal from './OrderModal'
import { emptyDraft, emptyItem } from './orderDraft'

beforeEach(() => {
  productPlatesMock.mockResolvedValue(new Map())
  vi.clearAllMocks()
  templatesMock.mockResolvedValue([])
  configMock.mockResolvedValue(DEFAULT_CONFIG)
  loadMock.mockResolvedValue({ orders: [], progress: {} })
  listPlatesMock.mockResolvedValue([])
  savePlatesMock.mockResolvedValue(undefined)
  createMock.mockResolvedValue({ id: 'order-9' })
  uploadMock.mockResolvedValue({})
})

function fillRequired() {
  fireEvent.change(screen.getByLabelText('Nombre'), {
    target: { value: 'Juan Pérez' },
  })
  fireEvent.change(screen.getByLabelText('Producto'), {
    target: { value: 'Vaso Boca' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Mañana' }))
  fireEvent.click(
    within(screen.getByRole('group', { name: 'Canal' })).getByRole('button', {
      name: 'WhatsApp negocio',
    }),
  )
}

function fillWithoutChannel() {
  fireEvent.change(screen.getByLabelText('Nombre'), {
    target: { value: 'Juan Pérez' },
  })
  fireEvent.change(screen.getByLabelText('Producto'), {
    target: { value: 'Vaso Boca' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Mañana' }))
}

describe('OrderModal — producto', () => {
  it('sugiere productos guardados buscando por palabras', async () => {
    templatesMock.mockResolvedValue([
      {
        id: 'p-boca',
        name: 'Vaso Camiseta 650 ml BOCA',
        basePrice: 24800,
        imageUrl: null,
        parts: [{ label: 'vaso', color: 'azul', quantity: 1 }],
      },
    ])
    render(<OrderModal orderId={null} onClose={vi.fn()} onSaved={vi.fn()} />)
    await waitFor(() => expect(templatesMock).toHaveBeenCalled())
    const input = screen.getByLabelText('Producto')
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: 'vaso boca' } })
    const list = await screen.findByRole('listbox', {
      name: 'Productos sugeridos',
    })
    fireEvent.click(
      within(list).getByRole('button', { name: /Vaso Camiseta 650 ml BOCA/ }),
    )
    expect(input).toHaveValue('Vaso Camiseta 650 ml BOCA')
    expect(
      screen.queryByRole('listbox', { name: 'Productos sugeridos' }),
    ).not.toBeInTheDocument()
  })
})

describe('OrderModal — placas del producto', () => {
  it('al elegir el producto trae sus placas y horas, según la cantidad', async () => {
    templatesMock.mockResolvedValue([
      {
        id: 'p-boca',
        name: 'Vaso Boca',
        basePrice: null,
        imageUrl: null,
        parts: [],
      },
    ])
    productPlatesMock.mockResolvedValue(
      new Map([
        [
          'p-boca',
          [
            {
              id: 'pp',
              saved: true,
              fileName: 'vaso.3mf',
              plateIndex: 1,
              copies: 1,
              doneCopies: 0,
              seconds: 3600,
              grams: 100,
              printerModel: null,
              filaments: [],
              thumbnail: null,
              thumbnailPath: null,
              units: 4,
            },
          ],
        ],
      ]),
    )
    render(<OrderModal orderId={null} onClose={vi.fn()} onSaved={vi.fn()} />)
    await waitFor(() => expect(productPlatesMock).toHaveBeenCalled())
    await act(async () => {})
    fireEvent.change(screen.getByLabelText('Producto'), {
      target: { value: 'Vaso Boca' },
    })
    fireEvent.change(screen.getByLabelText(/^Cant/), {
      target: { value: '10' },
    })
    expect(await screen.findByText('Placa 1')).toBeInTheDocument()
    expect(screen.getByLabelText('Copias')).toHaveValue(3)
    expect(screen.getByLabelText('Horas reales')).toHaveValue('3')
  })
})

describe('OrderModal — archivos', () => {
  it('guarda el pedido y después sube los archivos con su tipo', async () => {
    const onSaved = vi.fn()
    render(<OrderModal orderId={null} onClose={vi.fn()} onSaved={onSaved} />)
    fillRequired()

    fireEvent.click(screen.getByRole('button', { name: 'Comprobante' }))
    fireEvent.change(screen.getByLabelText('Nota del archivo'), {
      target: { value: 'seña' },
    })
    const file = new File(['x'], 'recibo.pdf', { type: 'application/pdf' })
    fireEvent.change(screen.getByLabelText(/agregar archivo/i), {
      target: { files: [file] },
    })
    expect(screen.getByText('Comprobante · seña')).toBeInTheDocument()

    fireEvent.click(
      screen.getByRole('button', { name: 'Guardar pedido y 1 archivo' }),
    )
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(createMock.mock.calls[0][0]).toMatchObject({
      customerName: 'Juan Pérez',
    })
    expect(uploadMock).toHaveBeenCalledWith(
      'order-9',
      file,
      'Comprobante · seña',
    )
    expect(onSaved.mock.calls[0][1]).toBeUndefined()
  })

  it('si un archivo falla, el pedido queda guardado y avisa', async () => {
    uploadMock.mockRejectedValue(new Error('storage down'))
    const onSaved = vi.fn()
    render(<OrderModal orderId={null} onClose={vi.fn()} onSaved={onSaved} />)
    fillRequired()
    const file = new File(['x'], 'foto.jpg', { type: 'image/jpeg' })
    fireEvent.change(screen.getByLabelText(/agregar archivo/i), {
      target: { files: [file] },
    })
    fireEvent.click(
      screen.getByRole('button', { name: 'Guardar pedido y 1 archivo' }),
    )
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(onSaved.mock.calls[0][1]).toMatch(/no se pudo subir: foto\.jpg/)
  })

  it('rechaza archivos que no son imagen ni PDF', () => {
    render(<OrderModal orderId={null} onClose={vi.fn()} onSaved={vi.fn()} />)
    const file = new File(['x'], 'datos.zip', { type: 'application/zip' })
    fireEvent.change(screen.getByLabelText(/agregar archivo/i), {
      target: { files: [file] },
    })
    expect(
      screen.getByText('Solo imágenes (JPG, PNG, WEBP…) o PDF.'),
    ).toBeInTheDocument()
  })
})

describe('OrderModal — cobros y canal', () => {
  const save = () =>
    fireEvent.click(screen.getByRole('button', { name: /^Guardar pedido/ }))

  it('al crear, no deja guardar sin canal', async () => {
    render(<OrderModal orderId={null} onClose={vi.fn()} onSaved={vi.fn()} />)
    fillWithoutChannel()
    expect(screen.getByText('Canal (obligatorio)')).toBeInTheDocument()
    save()
    expect(await screen.findByText('Elegí el canal.')).toBeInTheDocument()
    expect(createMock).not.toHaveBeenCalled()
  })

  it('con seña pide el medio de pago', async () => {
    render(<OrderModal orderId={null} onClose={vi.fn()} onSaved={vi.fn()} />)
    fillRequired()
    fireEvent.change(screen.getByLabelText('Total ($)'), {
      target: { value: '10000' },
    })
    fireEvent.change(screen.getByLabelText('Seña ($)'), {
      target: { value: '3000' },
    })
    save()
    expect(
      await screen.findByText('Elegí cómo pagó la seña.'),
    ).toBeInTheDocument()
    expect(createMock).not.toHaveBeenCalled()
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Medio de la seña' })).getByRole(
        'button',
        { name: 'Efectivo' },
      ),
    )
    save()
    await waitFor(() => expect(createMock).toHaveBeenCalled())
    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({
        deposit: '3000',
        depositMethod: 'cash',
        channel: expect.any(String),
      }),
      expect.anything(),
    )
  })

  it('el grupo de medios no aparece sin seña', () => {
    render(<OrderModal orderId={null} onClose={vi.fn()} onSaved={vi.fn()} />)
    expect(screen.queryByRole('group', { name: 'Medio de la seña' })).toBeNull()
  })

  it('al editar, la seña no se puede cambiar y no pide canal', async () => {
    loadDraftMock.mockResolvedValue({
      ...emptyDraft(),
      customerName: 'Juan Pérez',
      items: [{ ...emptyItem(), id: 'i1', product: 'Vaso Boca' }],
      dueDate: '2026-12-01',
      total: '5000',
      deposit: '2000',
      channel: null,
    })
    updateMock.mockResolvedValue({ id: 'o1' })
    render(<OrderModal orderId="o1" onClose={vi.fn()} onSaved={vi.fn()} />)
    const deposit = await screen.findByLabelText('Seña ($)')
    expect(deposit).toBeDisabled()
    expect(
      screen.getByText('Los cobros se registran desde el pedido.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Medio de la seña' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(updateMock).toHaveBeenCalled())
    expect(screen.queryByText('Elegí el canal.')).toBeNull()
  })

  it('muestra el aviso si la seña no se pudo registrar', async () => {
    createMock.mockResolvedValue({
      id: 'o1',
      paymentWarning:
        'Pedido guardado, pero no se pudo registrar la seña: x. Registrala desde el pedido.',
    })
    const onSaved = vi.fn()
    render(<OrderModal orderId={null} onClose={vi.fn()} onSaved={onSaved} />)
    fillRequired()
    save()
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(onSaved).toHaveBeenCalledWith(
      expect.anything(),
      expect.stringContaining('no se pudo registrar la seña'),
    )
  })

  it('al editar, bajar el total por debajo de la seña avisa en Total', async () => {
    loadDraftMock.mockResolvedValue({
      ...emptyDraft(),
      customerName: 'Juan Pérez',
      items: [{ ...emptyItem(), id: 'i1', product: 'Vaso Boca' }],
      dueDate: '2026-12-01',
      total: '5000',
      deposit: '2000',
    })
    render(<OrderModal orderId="o1" onClose={vi.fn()} onSaved={vi.fn()} />)
    fireEvent.change(await screen.findByLabelText('Total ($)'), {
      target: { value: '1000' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(
      await screen.findByText(
        'El total no puede ser menor a lo ya cobrado. Anulá un cobro desde el pedido si hace falta.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByText('La seña no puede superar el total.')).toBeNull()
    expect(updateMock).not.toHaveBeenCalled()
  })

  it('junta el aviso de archivos y el de la seña con un espacio', async () => {
    uploadMock.mockRejectedValue(new Error('down'))
    createMock.mockResolvedValue({ id: 'o1', paymentWarning: 'AVISO-SENA.' })
    const onSaved = vi.fn()
    render(<OrderModal orderId={null} onClose={vi.fn()} onSaved={onSaved} />)
    fillRequired()
    fireEvent.change(screen.getByLabelText(/agregar archivo/i), {
      target: { files: [new File(['x'], 'f.jpg', { type: 'image/jpeg' })] },
    })
    fireEvent.click(screen.getByRole('button', { name: /^Guardar pedido/ }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(onSaved.mock.calls[0][1]).toMatch(
      /Subilo desde el pedido. AVISO-SENA.$/,
    )
  })
})

describe('OrderModal — plazos', () => {
  // jsdom's File has no text().
  const gcode = () =>
    Object.assign(new File(['x'], 'pieza.gcode'), {
      text: async () =>
        '; filament used [g] = 100\n; estimated printing time (normal mode) = 20h 30m\n; filament_type = PLA\n; filament_colour = #ff0000\n; printer_model = Elegoo Neptune 4 Max\n',
    })

  it('sugiere una fecha y la completa con un toque', async () => {
    render(<OrderModal orderId={null} onClose={vi.fn()} onSaved={vi.fn()} />)
    const chip = await screen.findByRole('button', { name: /^Sugerida:/ })
    fireEvent.click(chip)
    expect(chip).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('Fecha de entrega')).not.toHaveValue('')
  })

  it('avisa si no da el tiempo y deja guardar igual', async () => {
    const onSaved = vi.fn()
    render(<OrderModal orderId={null} onClose={vi.fn()} onSaved={onSaved} />)
    await screen.findByRole('button', { name: /^Sugerida:/ })
    fillRequired()
    fireEvent.click(screen.getByRole('button', { name: 'Hoy' }))
    expect(screen.getByText(/^No da el tiempo para el/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Guardar pedido' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(savePlatesMock).not.toHaveBeenCalled()
  })

  it('si falla el cálculo, avisa y se carga como siempre', async () => {
    loadMock.mockRejectedValue(new Error('sin red'))
    const onSaved = vi.fn()
    render(<OrderModal orderId={null} onClose={vi.fn()} onSaved={onSaved} />)
    expect(
      await screen.findByText('No se pudo calcular la fecha.'),
    ).toBeInTheDocument()
    fillRequired()
    fireEvent.click(screen.getByRole('button', { name: 'Guardar pedido' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
  })

  it('el archivo laminado completa horas y máquina, y se guarda', async () => {
    savePlatesMock.mockRejectedValueOnce(new Error('x'))
    const onSaved = vi.fn()
    render(<OrderModal orderId={null} onClose={vi.fn()} onSaved={onSaved} />)
    fillRequired()
    fireEvent.change(screen.getByLabelText('Archivo laminado'), {
      target: { files: [gcode()] },
    })
    expect(await screen.findByText('Placa 1')).toBeInTheDocument()
    expect(screen.getByLabelText('Horas reales')).toHaveValue('20,5')
    expect(screen.getByRole('button', { name: 'Cama grande' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    fireEvent.change(screen.getByLabelText('Copias'), {
      target: { value: '2' },
    })
    expect(screen.getByLabelText('Horas reales')).toHaveValue('41')
    // Escritas a mano ya no se pisan: se ofrecen.
    fireEvent.change(screen.getByLabelText('Horas reales'), {
      target: { value: '50' },
    })
    fireEvent.change(screen.getByLabelText('Copias'), {
      target: { value: '3' },
    })
    expect(screen.getByLabelText('Horas reales')).toHaveValue('50')
    fireEvent.click(
      screen.getByRole('button', { name: 'Usar 61,5 h del archivo' }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Guardar pedido' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(createMock.mock.calls[0][0]).toMatchObject({
      printHours: '61,5',
      machineGroup: 'cama_grande',
    })
    expect(savePlatesMock.mock.calls[0][1]).toMatchObject([
      { copies: 3, seconds: 73800, fileName: 'pieza.gcode' },
    ])
    expect(onSaved.mock.calls[0][1]).toMatch(
      /no se pudieron guardar las placas/,
    )
  })

  it('explica cuando el archivo no sirve', async () => {
    render(<OrderModal orderId={null} onClose={vi.fn()} onSaved={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('Archivo laminado'), {
      target: { files: [new File(['x'], 'roto.3mf')] },
    })
    expect(
      await screen.findByText('No se pudo leer este archivo.'),
    ).toBeInTheDocument()
  })
})
