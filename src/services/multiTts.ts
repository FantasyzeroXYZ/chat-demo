import { LanServiceError, lanFetch, lanTarget, type LanTarget } from './lan.js'

/** MultiTTS 的发音人：id 用于 /forward 的 voice 参数 */
export type MultiTtsVoice = { id: string; name: string; catalog?: string }

type RawVoice = { id?: unknown; name?: unknown; voice?: unknown }
type RawCatalog = Record<string, RawVoice[] | undefined>

const clamp = (value: number) => Math.max(0, Math.min(100, Math.round(value)))

const asText = (value: unknown): string | null =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : null

/** 不同引擎的发音人字段不完全一致：优先 id，其次 voice / name */
const voiceFrom = (item: RawVoice, catalog?: string): MultiTtsVoice | null => {
  if (!item || typeof item !== 'object') {
    return null
  }
  const id = asText(item.id) ?? asText(item.voice) ?? asText(item.name)
  if (!id) {
    return null
  }
  return { id, name: asText(item.name) ?? id, ...(catalog ? { catalog } : {}) }
}

/** /voices 返回 { data: { catalog: { 引擎: [{ id, name }] } } }，也兼容直接返回数组 */
export const fetchMultiTtsVoices = async (
  target: LanTarget,
  signal?: AbortSignal
): Promise<MultiTtsVoice[]> => {
  const response = await lanFetch('/voices', target, { signal })
  let raw: unknown
  try {
    raw = await response.json()
  } catch {
    throw new LanServiceError('invalid /voices response')
  }
  const body = raw as { data?: { catalog?: RawCatalog }; catalog?: RawCatalog } | null
  const catalog = body?.data?.catalog ?? body?.catalog
  const voices: MultiTtsVoice[] = []
  const seen = new Set<string>()
  const push = (item: RawVoice, name?: string) => {
    const voice = voiceFrom(item, name)
    if (voice && !seen.has(voice.id)) {
      seen.add(voice.id)
      voices.push(voice)
    }
  }
  if (catalog && typeof catalog === 'object') {
    for (const [name, list] of Object.entries(catalog)) {
      if (!Array.isArray(list)) {
        continue
      }
      for (const item of list) {
        push(item, name)
      }
    }
  } else if (Array.isArray(raw)) {
    for (const item of raw as RawVoice[]) {
      push(item)
    }
  }
  // 空目录同样代表连接成功，不能按失败处理
  return voices
}

export type MultiTtsOptions = {
  voice?: string
  speed?: number
  pitch?: number
  volume?: number
}

/** /forward 的请求参数；volume 默认 35，过高会导致离线合成削波 */
const forwardParams = (text: string, options: MultiTtsOptions): URLSearchParams => {
  const params = new URLSearchParams({
    text,
    speed: String(clamp(options.speed ?? 50)),
    pitch: String(clamp(options.pitch ?? 50)),
    volume: String(clamp(options.volume ?? 35)),
  })
  if (options.voice) {
    params.set('voice', options.voice)
  }
  return params
}

/**
 * 直连 /forward 的音频 URL。媒体标签（<audio src>）加载跨源资源不需要 CORS 响应头，
 * 而 MultiTTS 转发服务通常不返回 CORS 头，静态页用 fetch 会被拦。朗读与试听改用本 URL，
 * 彻底绕开 CORS；需要音频字节的场景（入卡）仍用 synthesizeMultiTts。
 */
export const multiTtsForwardUrl = (
  text: string,
  target: LanTarget,
  options: MultiTtsOptions = {}
): string => `http://${lanTarget(target)}/forward?${forwardParams(text, options).toString()}`

/** /forward 返回 audio/wav 二进制；仅用于需要字节的场景（如入卡），静态页朗读勿用 */
export const synthesizeMultiTts = async (
  text: string,
  target: LanTarget,
  options: MultiTtsOptions = {},
  signal?: AbortSignal
): Promise<Blob> => {
  const response = await lanFetch(`/forward?${forwardParams(text, options).toString()}`, target, {
    signal,
  })
  const blob = await response.blob()
  if (blob.size === 0) {
    throw new LanServiceError('empty audio')
  }
  return blob
}

/** 去掉代码块与常见 Markdown 标记，避免把语法符号读出来 */
export const stripMarkdownForTts = (text: string): string =>
  text
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s*/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/[*_~]/g, '')
    .replace(/\r/g, '')
    .trim()

const TTS_SEGMENT_MAX = 60
/** 首段上限更小：出声延迟 ≈ 首段合成时间（约 0.1s/字），30 字可在 3 秒左右出声 */
const TTS_FIRST_SEGMENT_MAX = 30

/** 按句末与逗号级停顿切成短段合并到上限，过长硬切，用于边合成边播 */
export const splitTtsText = (text: string): string[] => {
  const clean = stripMarkdownForTts(text).replace(/\s+/g, ' ').trim()
  if (!clean) {
    return []
  }
  const clauses = clean.match(/[^。！？!?；;，、,:\n]+[。！？!?；;，、,:\n]?/g) ?? [clean]
  const segments: string[] = []
  let buffer = ''
  for (const clause of clauses) {
    const part = clause.trim()
    if (!part) {
      continue
    }
    const candidate = buffer ? `${buffer} ${part}` : part
    const max = segments.length === 0 ? TTS_FIRST_SEGMENT_MAX : TTS_SEGMENT_MAX
    if (candidate.length > max && buffer) {
      segments.push(buffer)
      buffer = part
    } else {
      buffer = candidate
    }
    // 单个分句超过上限时硬切；切完后用后续段的上限继续合并
    while (buffer.length > (segments.length === 0 ? TTS_FIRST_SEGMENT_MAX : TTS_SEGMENT_MAX)) {
      const cut = segments.length === 0 ? TTS_FIRST_SEGMENT_MAX : TTS_SEGMENT_MAX
      segments.push(buffer.slice(0, cut))
      buffer = buffer.slice(cut)
    }
  }
  if (buffer) {
    segments.push(buffer)
  }
  return segments
}
