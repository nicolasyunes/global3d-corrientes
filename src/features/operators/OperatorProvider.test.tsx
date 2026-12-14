import { act, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  listOperators: vi.fn(),
  operatorLogin: vi.fn(),
  operatorLogout: vi.fn(),
  operatorTouch: vi.fn(),
  canManageProducts: () => false,
}))
vi.mock('./operators.api', () => api)

import { OPERATOR_EXPIRED_EVENT, getOperatorToken } from '@/lib/operatorToken'
import { OperatorProvider } from './OperatorProvider'
import { useOperator, type OperatorContextValue } from './operator-context'

let ctx: OperatorContextValue
function Probe() {
  ctx = useOperator()
  return <p>{ctx.current?.name ?? 'bloqueado'}</p>
}

async function mount() {
  render(
    <OperatorProvider>
      <Probe />
    </OperatorProvider>,
  )
  await act(async () => {})
}

describe('OperatorProvider', () => {
  beforeEach(() => {
    localStorage.clear()
    api.listOperators.mockReset().mockResolvedValue([
      { id: 'a', name: 'Ana', role: 'admin' },
      { id: 'b', name: 'Beto', role: 'operator' },
    ])
    api.operatorLogin.mockReset().mockResolvedValue('pase-1')
    api.operatorLogout.mockReset().mockResolvedValue(undefined)
    api.operatorTouch.mockReset().mockResolvedValue(true)
  })

  it('sin pase no hay operador aunque haya quedado elegido', async () => {
    localStorage.setItem('g3d.operator', 'a')
    await mount()
    expect(screen.getByText('bloqueado')).toBeInTheDocument()
  })

  it('el PIN correcto guarda el pase', async () => {
    await mount()
    await act(async () => {
      expect(await ctx.select('a', '1111')).toBe(true)
    })
    expect(screen.getByText('Ana')).toBeInTheDocument()
    expect(getOperatorToken()).toBe('pase-1')
  })

  it('si la base rechaza el pase, bloquea y lo borra', async () => {
    await mount()
    await act(async () => {
      await ctx.select('a', '1111')
    })
    await act(async () => {
      window.dispatchEvent(new Event(OPERATOR_EXPIRED_EVENT))
    })
    expect(screen.getByText('bloqueado')).toBeInTheDocument()
    expect(api.operatorLogout).toHaveBeenCalled()
    expect(getOperatorToken()).toBeNull()
  })

  it('sigue a la persona elegida en otra pestaña', async () => {
    await mount()
    await act(async () => {
      await ctx.select('a', '1111')
    })
    await act(async () => {
      window.dispatchEvent(
        new StorageEvent('storage', { key: 'g3d.operator', newValue: 'b' }),
      )
    })
    expect(screen.getByText('Beto')).toBeInTheDocument()
  })
})
