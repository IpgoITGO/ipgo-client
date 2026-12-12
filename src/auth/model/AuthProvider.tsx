import {
  connectBrowser,
  getNotificationSettings,
  pushSupported,
  unsubscribeNativeBrowser,
} from '../../features/notifications/pushApi'
import { clearReceiptAttempts } from '../../features/receipts/model/attemptStorage'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  type PropsWithChildren,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react'

import { AUTH_EXPIRED_EVENT } from '../../shared/api/client'
import { forgetLocalLogin, getMe, login, logout, type Me } from '../api/authApi'
import {
  AuthContext,
  type AuthContextValue,
  type Credentials,
  type User,
} from './authContext'

const ME_KEY = ['auth', 'me'] as const

function toUser(me: Me): User {
  return { email: me.email, name: me.managerName, companyName: me.companyName }
}

export function AuthProvider({ children }: PropsWithChildren) {
  const queryClient = useQueryClient()
  const meQuery = useQuery({
    queryKey: ME_KEY,
    queryFn: getMe,
    retry: false,
    staleTime: Infinity,
  })
  const me = meQuery.data ?? null
  const [sessionExpired, setSessionExpired] = useState(false)

  const userId = me?.userId
  useEffect(() => {
    if (!userId || !pushSupported() || Notification.permission !== 'granted')
      return
    let active = true
    const reconcile = () => {
      void getNotificationSettings()
        .then((settings) => {
          if (active && settings.enabled) return connectBrowser(false)
        })
        .catch(() => undefined)
    }
    reconcile()
    const changed = (event: MessageEvent) => {
      if (event.data?.type === 'push-subscription-changed') reconcile()
    }
    navigator.serviceWorker.addEventListener('message', changed)
    return () => {
      active = false
      navigator.serviceWorker.removeEventListener('message', changed)
    }
  }, [userId])

  // 화면의 로그인 상태만 지웁니다. 서버를 부르지 않으므로
  // 401 → 만료 신호 → 지우기가 서로를 다시 부르지 않습니다.
  const clearSession = useCallback(() => {
    clearReceiptAttempts()
    queryClient.removeQueries({
      predicate: (query) => query.queryKey[0] !== ME_KEY[0],
    })
    queryClient.setQueryData(ME_KEY, null)
  }, [queryClient])

  const signIn = useCallback(
    async (credentials: Credentials) => {
      const me = await login(credentials)
      // 서버가 깨어나는 동안 로그인 화면을 먼저 보여 주므로, 앱 시작 때의 확인이 아직 끝나지
      // 않았을 수 있다. 그 확인을 멈춰 늦게 온 '로그인 안 됨' 결과가 방금 한 로그인을 덮지 않게 한다.
      await queryClient.cancelQueries({ queryKey: ME_KEY })
      queryClient.setQueryData(ME_KEY, me)
      setSessionExpired(false)
    },
    [queryClient],
  )

  // 서버 로그아웃이 끝나야 화면 로그인을 지운다. 실패하면 로그인은 그대로 두고 오류를 던진다.
  const signOut = useCallback(async () => {
    await logout()
    clearSession()
  }, [clearSession])

  // 서버 로그아웃은 실패했지만 셀러가 알고서 나가기를 고른 경우: 이 화면에서만 잊는다.
  const signOutLocally = useCallback(() => {
    void unsubscribeNativeBrowser().catch(() => undefined)
    forgetLocalLogin()
    clearSession()
  }, [clearSession])

  // 로그인한 상태에서 401을 받았을 때만 만료로 봅니다. 로그인 전 A4나 로그인 실패의
  // 401은 정상 응답이므로 다른 화면의 데이터를 지우면 안 됩니다.
  const handleExpired = useCallback(() => {
    if (!queryClient.getQueryData(ME_KEY)) return
    clearSession()
    setSessionExpired(true)
  }, [clearSession, queryClient])

  useEffect(() => {
    window.addEventListener(AUTH_EXPIRED_EVENT, handleExpired)
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, handleExpired)
  }, [handleExpired])

  const value = useMemo<AuthContextValue>(
    () => ({
      status: meQuery.isPending
        ? 'loading'
        : me
          ? 'authenticated'
          : 'anonymous',
      user: me ? toUser(me) : null,
      sessionExpired,
      signIn,
      signOut,
      signOutLocally,
    }),
    [me, meQuery.isPending, sessionExpired, signIn, signOut, signOutLocally],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
