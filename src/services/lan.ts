/**
 * 局域网服务直连请求。
 *
 * 静态页面直接请求 http://<host>:<port>，不依赖开发服务器代理，因此部署到静态托管后
 * Anki 制卡与 MultiTTS 朗读同样可用。跨域由服务端放行：
 * - AnkiConnect 在插件配置的 webCorsOriginList 中加入页面 origin（如
 *   https://fantasyzeroxyz.github.io），安卓端用 AnkiConnectAndroid 的 CORS Host；
 * - MultiTTS 需允许页面 origin 的跨域请求。
 * 在手机浏览器里 127.0.0.1 指向手机本机，与 VAMplayer 的语义一致，无需代理改写地址。
 */

export class LanServiceError extends Error {
  readonly detail: string

  constructor(detail: string) {
    super(detail)
    this.name = 'LanServiceError'
    this.detail = detail.slice(0, 160)
  }
}

export type LanTarget = { host: string; port: string }

export const lanTarget = ({ host, port }: LanTarget): string => {
  const trimmed = host.trim() || '127.0.0.1'
  // IPv6 字面量加方括号，便于直接拼进 URL
  const hostPart = trimmed.includes(':') && !trimmed.startsWith('[') ? `[${trimmed}]` : trimmed
  return `${hostPart}:${port.trim() || '80'}`
}

export const lanErrorDetail = (error: unknown): string =>
  error instanceof LanServiceError
    ? error.detail
    : error instanceof Error
      ? error.message
      : String(error)

/** path 是目标服务上的真实路径（含 query），例如 /anki 的 '/'、MultiTTS 的 '/voices' */
export const lanFetch = async (
  path: string,
  target: LanTarget,
  init: RequestInit = {}
): Promise<Response> => {
  const url = `http://${lanTarget(target)}${path.startsWith('/') ? path : `/${path}`}`
  let response: Response
  try {
    response = await fetch(url, init)
  } catch (error) {
    throw new LanServiceError(lanErrorDetail(error))
  }
  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new LanServiceError(detail || `HTTP ${response.status}`)
  }
  return response
}
