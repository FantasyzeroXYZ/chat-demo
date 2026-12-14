/**
 * 局域网服务的同源代理请求。
 * 浏览器直连 http://<IP>:8774 / :8765 会被 CORS 与 AnkiConnect 的 Origin 白名单拦截，
 * 因此统一请求 dev server 的 /__lan/*，由 rspack 中间件转发并剥掉 Origin。
 */
export const LAN_PROXY_PREFIX = '/__lan'
export const LAN_TARGET_HEADER = 'x-lan-target'
/** 目标填回环地址时启用：由代理改写成发起请求的客户端 IP */
export const LAN_CLIENT_HEADER = 'x-lan-client'

export type LanTarget = { host: string; port: string }

export const isLoopbackHost = (host: string): boolean =>
  /^(127\.0\.0\.1|localhost|::1|\[::1\])$/i.test(host.trim())

export class LanServiceError extends Error {
  readonly detail: string

  constructor(detail: string) {
    super(detail)
    this.name = 'LanServiceError'
    this.detail = detail.slice(0, 160)
  }
}

export const lanTarget = ({ host, port }: LanTarget): string => {
  const trimmed = host.trim() || '127.0.0.1'
  // IPv6 字面量加方括号，避免与服务端的 host:port 拆分混淆
  const hostPart = trimmed.includes(':') && !trimmed.startsWith('[') ? `[${trimmed}]` : trimmed
  return `${hostPart}:${port.trim() || '80'}`
}

export const lanErrorDetail = (error: unknown): string =>
  error instanceof LanServiceError
    ? error.detail
    : error instanceof Error
      ? error.message
      : String(error)

export const lanFetch = async (
  path: string,
  target: LanTarget,
  init: RequestInit = {}
): Promise<Response> => {
  const headers = new Headers(init.headers)
  headers.set(LAN_TARGET_HEADER, lanTarget(target))
  // 手机访问时 127.0.0.1 指手机本机服务，交由代理按客户端 IP 改写
  if (isLoopbackHost(target.host)) {
    headers.set(LAN_CLIENT_HEADER, '1')
  }
  let response: Response
  try {
    response = await fetch(`${LAN_PROXY_PREFIX}${path}`, { ...init, headers })
  } catch (error) {
    throw new LanServiceError(lanErrorDetail(error))
  }
  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new LanServiceError(detail || `HTTP ${response.status}`)
  }
  return response
}
