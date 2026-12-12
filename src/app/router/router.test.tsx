import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http } from 'msw'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'

import { login } from '../../auth/api/authApi'
import { server } from '../../mocks/server'
import { setAccessToken } from '../../shared/api/client'
import { signInAsSeller } from '../../test/signIn'
import { AppProviders } from '../providers/AppProviders'
import { routes } from './router'

// 실패한 테스트가 갱신을 붙잡은 채 끝나도 다음 테스트의 갱신이 기다리지 않게 풀어 줍니다.
const holds: Array<() => void> = []
afterEach(() => holds.splice(0).forEach((release) => release()))

// 서버가 깨어나는 동안처럼 앱 시작 때의 로그인 확인(갱신 요청)을 붙잡아 둡니다.
// 풀어 주면 원래 mock 처리로 넘어갑니다.
function holdRefresh() {
  let release = () => {}
  const released = new Promise<void>((resolve) => {
    release = resolve
  })
  holds.push(release)
  server.use(
    http.post('/api/auth/refresh', async () => {
      await released
    }),
  )
  return release
}

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>,
  )
  return router
}

describe('서버가 깨어나는 동안', () => {
  it('첫 화면(/)은 로그인 확인을 기다리지 않고 로그인 화면을 보여 준다', async () => {
    const release = holdRefresh()
    const router = renderAt('/')

    expect(
      await screen.findByRole('heading', { name: '다시 오신 걸 환영해요' }),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('이메일')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/login')

    await act(async () => release())
    expect(
      screen.getByRole('heading', { name: '다시 오신 걸 환영해요' }),
    ).toBeInTheDocument()
  })

  it('확인 결과 이미 로그인한 사람이면 대시보드로 보낸다', async () => {
    // 전에 로그인해 리프레시 쿠키만 남은 상태(새로고침)입니다.
    await login({ email: 'seller@a.com', password: 'pass1234' })
    setAccessToken(null)
    const release = holdRefresh()
    const router = renderAt('/login')

    expect(await screen.findByLabelText('이메일')).toBeInTheDocument()

    await act(async () => release())
    expect(
      await screen.findByRole('heading', {
        name: '지금 넣어야 할 상품이 6개 있어요',
      }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/dashboard')
  })

  it('보호된 화면은 확인이 끝날 때까지 기다린다', async () => {
    const release = holdRefresh()
    renderAt('/dashboard')

    expect(
      await screen.findByRole('heading', { name: '잠깐만요, 불러오고 있어요' }),
    ).toBeInTheDocument()
    expect(screen.queryByLabelText('이메일')).not.toBeInTheDocument()

    await act(async () => release())
    expect(
      await screen.findByRole('heading', { name: '로그인' }),
    ).toBeInTheDocument()
  })
})

describe('app router', () => {
  it('보호된 route를 로그인으로 보내고 로그인 후 대시보드로 간다', async () => {
    const user = userEvent.setup()
    const router = createMemoryRouter(routes, {
      initialEntries: ['/dashboard'],
    })

    render(
      <AppProviders>
        <RouterProvider router={router} />
      </AppProviders>,
    )

    expect(
      await screen.findByRole('heading', { name: '로그인' }),
    ).toBeInTheDocument()

    await signInAsSeller(user)

    expect(
      await screen.findByRole('heading', {
        name: '지금 넣어야 할 상품이 6개 있어요',
      }),
    ).toBeInTheDocument()
  })

  it('다른 화면에서 로그인으로 보내져도 로그인하면 대시보드로 간다', async () => {
    const user = userEvent.setup()
    const router = createMemoryRouter(routes, {
      initialEntries: ['/settings'],
    })

    render(
      <AppProviders>
        <RouterProvider router={router} />
      </AppProviders>,
    )

    expect(
      await screen.findByRole('heading', { name: '로그인' }),
    ).toBeInTheDocument()

    await signInAsSeller(user)

    expect(
      await screen.findByRole('heading', {
        name: '지금 넣어야 할 상품이 6개 있어요',
      }),
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/dashboard')
  })
})
