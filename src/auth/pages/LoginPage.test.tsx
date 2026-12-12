import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'

import { AppProviders } from '../../app/providers/AppProviders'
import { routes } from '../../app/router/router'
import { server } from '../../mocks/server'

function renderLogin() {
  const router = createMemoryRouter(routes, { initialEntries: ['/login'] })

  return render(
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>,
  )
}

describe('LoginPage', () => {
  it('로그인 탭이 현재 화면으로 표시되고 회원가입 탭이 있다', async () => {
    renderLogin()

    expect(await screen.findByRole('link', { name: '로그인' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(screen.getByRole('link', { name: '회원가입' })).toHaveAttribute(
      'href',
      '/signup',
    )
    expect(
      screen.getByRole('heading', { name: '다시 오신 걸 환영해요' }),
    ).toBeInTheDocument()
  })

  it('회원가입을 마치고 오면 안내 문구를 보여주고 이메일을 미리 채운다', async () => {
    const router = createMemoryRouter(routes, {
      initialEntries: [
        { pathname: '/login', state: { signedUp: 'new@b.com' } },
      ],
    })
    render(
      <AppProviders>
        <RouterProvider router={router} />
      </AppProviders>,
    )

    expect(
      await screen.findByText('가입을 마쳤어요. 로그인해 주세요.'),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('이메일')).toHaveValue('new@b.com')
    // 가입 직후에만 오른쪽 그림 문구가 첫 수불부 안내로 바뀐다(11/13)
    expect(
      screen.getByText(/로그인하고 첫 수불부를 올려 보세요/),
    ).toBeInTheDocument()
  })

  it('아이디 저장을 켜고 로그인하면 다음에 이메일을 미리 채운다', async () => {
    const user = userEvent.setup()
    renderLogin()

    await user.type(await screen.findByLabelText('이메일'), 'seller@a.com')
    await user.type(screen.getByLabelText('비밀번호'), 'pass1234')
    await user.click(screen.getByRole('checkbox', { name: '아이디 저장' }))
    await user.click(screen.getByRole('button', { name: '로그인' }))

    await waitFor(() =>
      expect(localStorage.getItem('ipgo:saved-email')).toBe('seller@a.com'),
    )
    localStorage.removeItem('ipgo:saved-email')
  })

  it('저장된 이메일이 있으면 채워 두고 아이디 저장을 켜 둔다', async () => {
    localStorage.setItem('ipgo:saved-email', 'seller@a.com')
    renderLogin()

    expect(await screen.findByLabelText('이메일')).toHaveValue('seller@a.com')
    expect(screen.getByRole('checkbox', { name: '아이디 저장' })).toBeChecked()
    localStorage.removeItem('ipgo:saved-email')
  })

  it('빈 칸으로 로그인하면 칸마다 안내를 보여준다', async () => {
    const user = userEvent.setup()
    renderLogin()

    await user.click(await screen.findByRole('button', { name: '로그인' }))

    expect(
      await screen.findByText('올바른 이메일 주소를 입력해 주세요.'),
    ).toBeInTheDocument()
    expect(screen.getByText('비밀번호를 입력해 주세요.')).toBeInTheDocument()
    expect(screen.getByLabelText('이메일')).toHaveAttribute(
      'aria-invalid',
      'true',
    )
  })

  it('서버에 연결하지 못하면 비밀번호 오류와 다른 문구를 보여준다', async () => {
    // 가짜 서버가 안 붙어 보안 토큰 요청에 홈페이지 HTML이 돌아오는 경우
    server.use(
      http.get('/api/auth/csrf', () => HttpResponse.html('<html></html>')),
    )
    const user = userEvent.setup()
    renderLogin()

    await user.type(await screen.findByLabelText('이메일'), 'seller@a.com')
    await user.type(screen.getByLabelText('비밀번호'), 'pass1234')
    await user.click(screen.getByRole('button', { name: '로그인' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '서버에 연결하지 못했어요',
    )
    expect(
      screen.queryByText('이메일 또는 비밀번호가 맞지 않아요.'),
    ).not.toBeInTheDocument()
  })
  describe('로그인이 오래 걸릴 때', () => {
    afterEach(() => vi.useRealTimers())

    it('3초가 지나도 끝나지 않으면 서버를 준비하고 있다고 알리고, 끝나면 지운다', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      let release = () => {}
      const released = new Promise<void>((resolve) => {
        release = resolve
      })
      let received = false
      onTestFinished(() => release())
      server.use(
        http.post('/api/auth/login', async () => {
          received = true
          await released
          return HttpResponse.json(
            { code: 'INVALID_CREDENTIALS', message: '확인해주세요.' },
            { status: 401 },
          )
        }),
      )
      const user = userEvent.setup({
        advanceTimers: vi.advanceTimersByTime.bind(vi),
      })
      renderLogin()

      await user.type(await screen.findByLabelText('이메일'), 'seller@a.com')
      await user.type(screen.getByLabelText('비밀번호'), 'pass1234')
      await user.click(screen.getByRole('button', { name: '로그인' }))
      await vi.waitFor(() => expect(received).toBe(true))

      // 시계가 실제 시간과 함께 흐르므로(느린 CI) 3초 직전 경계 대신 요청 직후와 3초 뒤를 비교합니다.
      const hint = /서버를 준비하고 있어요/
      expect(screen.queryByText(hint)).not.toBeInTheDocument()
      act(() => vi.advanceTimersByTime(3000))
      expect(screen.getByRole('status')).toHaveTextContent(
        '서버를 준비하고 있어요. 처음 접속하면 30초 정도 걸릴 수 있어요.',
      )

      release()
      expect(await screen.findByRole('alert')).toHaveTextContent(
        '이메일 또는 비밀번호가 맞지 않아요.',
      )
      expect(screen.queryByText(hint)).not.toBeInTheDocument()
    })
  })

  it('아이디·비밀번호 찾기 링크로 창을 열고, 로그인하기로 이메일을 채운다', async () => {
    const user = userEvent.setup()
    renderLogin()

    await user.click(
      await screen.findByRole('button', { name: '아이디·비밀번호 찾기' }),
    )
    await user.click(screen.getByRole('tab', { name: '비밀번호 찾기' }))
    const dialog = within(screen.getByRole('dialog'))
    await user.type(dialog.getByLabelText('이메일'), 'seller@a.com')
    await user.click(screen.getByRole('button', { name: '코드 보내기' }))
    await user.type(await screen.findByLabelText('인증 코드'), '123456')
    await user.click(screen.getByRole('button', { name: '확인' }))
    await user.type(await screen.findByLabelText('새 비밀번호'), 'Abcd1234!')
    await user.type(screen.getByLabelText('새 비밀번호 확인'), 'Abcd1234!')
    await user.click(screen.getByRole('button', { name: '비밀번호 바꾸기' }))
    await user.click(await screen.findByRole('button', { name: '로그인하기' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByLabelText('이메일')).toHaveValue('seller@a.com')
  })
})
