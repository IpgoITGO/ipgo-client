import { Navigate, Outlet, useLocation } from 'react-router-dom'

import { useAuth } from '../../auth/model/useAuth'
import boxClosed from '../../features/billing/assets/box-closed.webp'
import { AsyncState } from '../../shared/ui/AsyncState/AsyncState'
import styles from './routeGuards.module.css'

function AuthChecking() {
  return (
    <AsyncState
      description=""
      loader={<img alt="" className={styles.hop} src={boxClosed} />}
      status="loading"
      title="잠깐만요, 불러오고 있어요"
    >
      <span aria-hidden="true" className={styles.dots}>
        <i />
        <i />
        <i />
      </span>
    </AsyncState>
  )
}

// 서버가 깨어나는 동안(최대 30초 안팎)에도 로그인 확인을 기다리지 않고 로그인 화면부터 보여 준다.
// 확인 결과 이미 로그인한 사람이면 PublicOnly가 대시보드로 보낸다.
export function RootRedirect() {
  const { status } = useAuth()

  return (
    <Navigate
      to={status === 'authenticated' ? '/dashboard' : '/login'}
      replace
    />
  )
}

// 로그인한 사람은 로그인·회원가입 화면 대신 늘 대시보드로 보냅니다. (가려던 화면으로 돌려보내지 않음)
// 로그인 확인 중에는 화면을 먼저 보여 주고, 확인이 끝나 로그인 상태면 그때 대시보드로 보냅니다.
export function PublicOnly() {
  const { status } = useAuth()

  return status === 'authenticated' ? (
    <Navigate to="/dashboard" replace />
  ) : (
    <Outlet />
  )
}

export function RequireAuth() {
  const { status } = useAuth()
  const location = useLocation()

  if (status === 'loading') return <AuthChecking />

  if (status === 'anonymous') {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  return <Outlet />
}
