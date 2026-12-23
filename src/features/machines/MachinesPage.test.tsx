import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { DEFAULT_CONFIG } from '@/features/capacity/capacity'

const api = vi.hoisted(() => ({
  loadMachines: vi.fn(),
  startJob: vi.fn(),
  finishJob: vi.fn(),
  updatePrinter: vi.fn(),
}))
vi.mock('./machines.api', async () => ({
  ...(await vi.importActual<object>('./machines.api')),
  ...api,
}))
vi.mock('@/features/filaments/filaments.api', () => ({
  listLines: vi.fn().mockResolvedValue([]),
}))
vi.mock('@/features/operators/operator-context', () => ({
  useOperator: () => ({ current: { id: 'op-1' } }),
}))
import MachinesPage from './MachinesPage'
import { stockProducts } from './machines.api'

const printer = (id: string, patch = {}) => ({
  id,
  name: id,
  model: 'A1',
  group: 'multicolor',
  active: true,
  loaded: [],
  ...patch,
})
const order = {
  id: 'o1',
  title: 'Trofeo',
  customer: 'Ana',
  status: 'new',
  due_date: '2099-01-10',
  waiting_reason: null,
  flexible: false,
  urgent: false,
  pp_sand: false,
  pp_paint: false,
  print_size: 'chico',
  print_hours: null,
  machine_group: 'multicolor',
  waitingPieces: true,
}
const running = {
  id: 'j1',
  printer_id: 'P1S',
  order_id: 'o2',
  plate_id: null,
  product_id: null,
  label: 'Llaveros',
  quantity: 1,
  print_seconds: 3600,
  filaments: [],
  started_at: new Date().toISOString(),
  expected_end: new Date(Date.now() + 3_600_000).toISOString(),
  ended_at: null,
  result: null,
}

beforeEach(() => {
  vi.clearAllMocks()
  api.loadMachines.mockResolvedValue({
    cfg: DEFAULT_CONFIG,
    printers: [
      printer('P1S'),
      printer('A1'),
      printer('Rota', { active: false }),
    ],
    jobs: [running],
    orders: [order],
    progress: {},
    plates: new Map(),
    products: [{ id: 'm', name: 'Mate', sold: 7, last: null }],
  })
  api.startJob.mockResolvedValue(undefined)
  api.finishJob.mockResolvedValue(undefined)
})
const show = () =>
  render(
    <MemoryRouter>
      <MachinesPage />
    </MemoryRouter>,
  )
const card = (name: string) => screen.findByRole('region', { name })

it('recomienda en la libre y la pone en marcha', async () => {
  show()
  const free = within(await card('A1'))
  expect(free.getByText(/Horas estimadas por tamaño/)).toBeInTheDocument()
  fireEvent.click(free.getByRole('button', { name: 'Empezar Trofeo en A1' }))
  await waitFor(() =>
    expect(api.startJob).toHaveBeenCalledWith(
      expect.objectContaining({ printerId: 'A1', orderId: 'o1', hours: 3 }),
      'op-1',
    ),
  )
  expect(within(await card('Rota')).queryByText(/Empezar/)).toBeNull()
})

it('anota si salió bien; una falla pide confirmar', async () => {
  show()
  const busy = within(await card('P1S'))
  expect(busy.getByText(/faltan 1 h/)).toBeInTheDocument()
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
  fireEvent.click(busy.getByRole('button', { name: 'Falló' }))
  expect(confirm).toHaveBeenCalled()
  expect(api.finishJob).not.toHaveBeenCalled()
  fireEvent.click(busy.getByRole('button', { name: 'Salió bien' }))
  await waitFor(() =>
    expect(api.finishJob).toHaveBeenCalledWith('j1', 'ok', 'op-1'),
  )
})

it('un error de la base se muestra', async () => {
  api.startJob.mockRejectedValue(new Error('Esa máquina ya está imprimiendo'))
  show()
  fireEvent.click(
    within(await card('A1')).getByRole('button', { name: /^Empezar/ }),
  )
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'ya está imprimiendo',
  )
})

it('carga a mano un producto para el local', async () => {
  show()
  const free = within(await card('A1'))
  fireEvent.click(free.getByRole('button', { name: 'Poner otra cosa' }))
  fireEvent.change(free.getByLabelText('Qué se imprime'), {
    target: { value: 'm' },
  })
  expect(free.getByRole('button', { name: 'Empezar' })).toBeDisabled()
  fireEvent.change(free.getByLabelText('Horas'), { target: { value: '4,5' } })
  fireEvent.change(free.getByLabelText('Unidades'), { target: { value: '3' } })
  fireEvent.click(free.getByRole('button', { name: 'Empezar' }))
  await waitFor(() =>
    expect(api.startJob).toHaveBeenCalledWith(
      {
        printerId: 'A1',
        productId: 'm',
        label: 'Mate',
        hours: 4.5,
        quantity: 3,
      },
      'op-1',
    ),
  )
})

it('relleno: lo más vendido primero, con el último tiempo', () => {
  const list = stockProducts(
    [
      { id: 'a', name: 'A' },
      { id: 'b', name: 'B' },
      { id: 'c', name: 'C' },
    ],
    [
      { product_id: 'a', quantity: 1 },
      { product_id: 'b', quantity: 5 },
    ],
    [
      {
        ...running,
        task_id: null,
        product_id: 'b',
        quantity: 2,
        started_by: null,
        ended_by: null,
      },
    ],
    [],
  )
  expect(list).toEqual([
    {
      id: 'b',
      name: 'B',
      sold: 5,
      last: { hours: 1, quantity: 2, group: 'multicolor' },
    },
    { id: 'a', name: 'A', sold: 1, last: null },
  ])
})
