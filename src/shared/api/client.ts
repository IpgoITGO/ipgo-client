import { env } from '../config/env'

export const AUTH_EXPIRED_EVENT = 'ipgo:auth-expired'

// 서버가 오류와 함께 보내는 추가 정보입니다. 예: `{ field: 'email' }`, 409의 `{ reason, existing }`.
// 칸마다 모양이 달라 값은 쓰는 쪽에서 확인합니다.
export type ErrorDetails = Record<string, unknown>

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: ErrorDetails,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

// 화면에 띄울 오류 문구. 서버가 준 안내(ApiError)만 그대로 쓰고, 화면 코드 오류처럼
// 개발자용 영어 문구("Cannot read properties of undefined …")는 사용자에게 보이지 않게 바꾼다.
export function errorText(error: unknown) {
  return error instanceof ApiError
    ? error.message
    : '잠시 뒤 다시 시도해 주세요. 계속되면 알려 주세요.'
}

// 서버에 닿지 못했거나 서버가 아닌 곳(예: 가짜 서버가 안 붙어 홈페이지 HTML)이 답한 경우의 code입니다.
export const CONNECTION_FAILED = 'CONNECTION_FAILED'
const CONNECTION_FAILED_MESSAGE =
  '서버에 연결하지 못했어요. 새로고침한 뒤 다시 시도해 주세요. 계속되면 알려 주세요.'

function connectionFailed(status = 0) {
  return new ApiError(status, CONNECTION_FAILED, CONNECTION_FAILED_MESSAGE)
}

// 모의 API 부트스트랩에서만 설정한다. 실제 API 모드에는 준비 검사나 MSW 의존성이 없다.
let checkRequestReadiness: (() => Promise<void>) | undefined

export function setApiRequestReadinessCheck(check: () => Promise<void>) {
  checkRequestReadiness = check
  return () => {
    if (checkRequestReadiness === check) checkRequestReadiness = undefined
  }
}

type ErrorBody = {
  code?: string
  message?: string
  details?: unknown
}

// details는 객체일 때만 넘깁니다. null·배열·글자처럼 엉뚱한 값이면 없는 것으로 봅니다.
function toDetails(value: unknown): ErrorDetails | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as ErrorDetails)
    : undefined
}

type CsrfToken = {
  headerName: string
  token: string
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

// 서버는 변경 요청(POST 등)마다 CSRF 토큰을 요구합니다. 한 번 받은 토큰을 재사용합니다.
let csrfToken: CsrfToken | null = null

// 로그인·로그아웃처럼 서버가 세션과 토큰을 새로 발급할 때 호출해 토큰을 다시 받게 합니다.
export function resetCsrfToken() {
  csrfToken = null
}

// 액세스 JWT(15분)는 메모리에만 둡니다. 새로고침으로 잃으면 리프레시 쿠키로 다시 받습니다.
let accessToken: string | null = null

export function setAccessToken(token: string | null) {
  accessToken = token
}

export function hasAccessToken() {
  return accessToken !== null
}

const REFRESH_PATH = '/auth/refresh'

// 여러 요청이 동시에 만료돼도 갱신은 한 번만 보내고 나머지는 같은 결과를 기다립니다.
// 서버가 리프레시 토큰을 갱신마다 바꾸므로 두 번 보내면 두 번째가 재사용으로 거절됩니다.
let refreshing: Promise<void> | null = null

export function refreshAccessToken() {
  // 쿠키는 탭 사이에 공유된다. 서로 다른 탭도 갱신을 순서대로 보내야
  // 회전한 리프레시 토큰의 재사용으로 서버 세션이 폐기되지 않는다.
  const renew = async () => {
    // 서버가 깨어나는 동안 갱신을 기다리다 사용자가 먼저 로그인했으면 그 토큰을 그대로 둔다.
    const before = accessToken
    try {
      const body = await apiRequest<{ accessToken: string }>(REFRESH_PATH, {
        method: 'POST',
      })
      if (accessToken === before) setAccessToken(body.accessToken)
    } catch (error) {
      if (accessToken === before) setAccessToken(null)
      throw error
    }
  }
  refreshing ??= (
    typeof navigator !== 'undefined' && navigator.locks?.request
      ? navigator.locks.request('ipgo:auth-refresh', renew)
      : renew()
  ).finally(() => {
    refreshing = null
  })
  return refreshing
}

export async function apiRequest<T>(
  path: string,
  init?: RequestInit,
  onResponseHeaders?: (headers: Headers) => void,
): Promise<T> {
  const needsCsrf = !SAFE_METHODS.has((init?.method ?? 'GET').toUpperCase())
  // 요청을 시작할 때의 토큰. 응답을 기다리는 동안 로그인으로 토큰이 바뀌었으면
  // 늦게 온 401은 이전 상태의 결과라 새 로그인을 지우거나 만료로 알리지 않는다.
  let startToken = accessToken
  let response = await send(path, init, needsCsrf)

  // 토큰이 바뀌었을 수 있으므로 403이면 새 토큰으로 한 번만 다시 시도합니다.
  if (response.status === 403 && needsCsrf) {
    resetCsrfToken()
    response = await send(path, init, needsCsrf)
  }

  let errorBody: ErrorBody | null = null
  if (!response.ok) errorBody = await readJson<ErrorBody>(response)

  // 액세스 JWT 만료만 갱신 대상입니다. 갱신하고 원래 요청을 한 번만 다시 보냅니다.
  // 갱신 요청 자신은 갱신하지 않고, 갱신이 실패하면 그 오류(401)를 그대로 던집니다.
  if (errorBody?.code === 'ACCESS_TOKEN_EXPIRED' && path !== REFRESH_PATH) {
    await refreshAccessToken()
    startToken = accessToken
    response = await send(path, init, needsCsrf)
    errorBody = response.ok ? null : await readJson<ErrorBody>(response)
  }

  if (!response.ok) {
    if (response.status === 401 && accessToken === startToken) {
      setAccessToken(null)
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT))
      }
    }

    // JSON이 아닌 404·5xx 응답은 우리 서버가 아니라 다른 곳이 답한 것이라 연결 문제로 봅니다.
    if (!errorBody && (response.status === 404 || response.status >= 500)) {
      throw connectionFailed(response.status)
    }
    throw new ApiError(
      response.status,
      errorBody?.code ?? 'UNKNOWN_ERROR',
      errorBody?.message ?? '요청을 처리하지 못했습니다.',
      toDetails(errorBody?.details),
    )
  }

  onResponseHeaders?.(response.headers)
  if (response.status === 204) {
    return undefined as T
  }

  const body = await readJson<T>(response)
  // 성공(200)인데 JSON이 아니면 홈페이지 HTML 같은 엉뚱한 응답입니다.
  if (body === null) throw connectionFailed(response.status)
  return body
}

// 네트워크 오류(서버 꺼짐, 인터넷 끊김, 브라우저 차단)는 fetch가 TypeError로 던집니다.
async function request(url: string, init?: RequestInit) {
  try {
    // 준비를 확인한 뒤 한 번만 전송한다. 복구를 이유로 POST를 다시 보내지 않는다.
    await checkRequestReadiness?.()
    return await fetch(url, init)
  } catch {
    throw connectionFailed()
  }
}

async function send(
  path: string,
  init: RequestInit | undefined,
  needsCsrf: boolean,
) {
  const csrf = needsCsrf ? await getCsrfToken() : null
  const headers = new Headers(init?.headers)
  if (!headers.has('Accept')) headers.set('Accept', 'application/json')
  if (accessToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${accessToken}`)
  }
  // JSON 문자열의 기본 형식만 채우고 폼·파일의 형식은 fetch에 맡긴다.
  if (typeof init?.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  if (csrf) headers.set(csrf.headerName, csrf.token)

  // 리프레시·CSRF 쿠키가 로그인·갱신·로그아웃에 함께 가야 하므로 쿠키를 항상 보냅니다.
  return request(createApiUrl(path), {
    credentials: 'include',
    ...init,
    headers,
  })
}

async function getCsrfToken() {
  if (csrfToken) return csrfToken

  const response = await request(createApiUrl('/auth/csrf'), {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  })

  if (!response.ok) {
    // 보안 토큰 주소가 없거나(404) 서버가 죽은(5xx) 경우는 연결 문제로 봅니다.
    if (response.status === 404 || response.status >= 500) {
      throw connectionFailed(response.status)
    }
    throw new ApiError(
      response.status,
      'CSRF_UNAVAILABLE',
      '요청에 필요한 보안 정보를 받지 못했습니다.',
    )
  }

  const body = await readJson<CsrfToken>(response)
  if (!body?.token) throw connectionFailed(response.status)
  csrfToken = body
  return csrfToken
}

function createApiUrl(path: string) {
  if (/^https?:\/\//.test(path)) {
    return path
  }

  return `${env.apiBaseUrl.replace(/\/$/, '')}/${path.replace(/^\//, '')}`
}

async function readJson<T>(response: Response): Promise<T | null> {
  try {
    return (await response.json()) as T
  } catch {
    return null
  }
}
