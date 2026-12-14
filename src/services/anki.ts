import { LanServiceError, lanFetch, type LanTarget } from './lan.js'

export type AnkiNote = {
  deckName: string
  modelName: string
  fields: Record<string, string>
  tags: string[]
}

type AnkiResponse = { result?: unknown; error?: unknown }

/** AnkiConnect JSON-RPC v6：POST 根路径，响应取 result，error 非空即失败 */
export const ankiInvoke = async <T>(
  action: string,
  params: Record<string, unknown> | undefined,
  target: LanTarget,
  signal?: AbortSignal
): Promise<T> => {
  const response = await lanFetch('/anki', target, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, version: 6, params: params ?? {} }),
    signal,
  })
  let raw: unknown
  try {
    raw = await response.json()
  } catch {
    throw new LanServiceError('invalid AnkiConnect response')
  }
  if (!raw || typeof raw !== 'object') {
    throw new LanServiceError('invalid AnkiConnect response')
  }
  const body = raw as AnkiResponse
  if (body.error) {
    throw new LanServiceError(String(body.error).replace(/^java\.lang\.Exception:\s*/, ''))
  }
  return body.result as T
}

export const ankiVersion = (target: LanTarget, signal?: AbortSignal) =>
  ankiInvoke<number>('version', undefined, target, signal)

export const ankiDeckNames = (target: LanTarget, signal?: AbortSignal) =>
  ankiInvoke<string[]>('deckNames', undefined, target, signal)

export const ankiModelNames = (target: LanTarget, signal?: AbortSignal) =>
  ankiInvoke<string[]>('modelNames', undefined, target, signal)

export const ankiModelFieldNames = (target: LanTarget, modelName: string, signal?: AbortSignal) =>
  ankiInvoke<string[]>('modelFieldNames', { modelName }, target, signal)

export const ankiAddNote = (target: LanTarget, note: AnkiNote, signal?: AbortSignal) =>
  ankiInvoke<number | null>('addNote', { note }, target, signal)

/** 写入 Anki 媒体库：data 为 base64，或直接给 url 由 Anki 端下载 */
export const ankiStoreMediaFile = (
  target: LanTarget,
  media: { filename: string; data?: string; url?: string },
  signal?: AbortSignal
) => {
  const params: Record<string, unknown> = { filename: media.filename }
  if (media.data !== undefined) {
    params.data = media.data
  }
  if (media.url !== undefined) {
    params.url = media.url
  }
  return ankiInvoke<string>('storeMediaFile', params, target, signal)
}

const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Anki 字段是 HTML：先转义再换行转 <br> */
export const toFieldHtml = (value: string) => escapeHtml(value).replace(/\r?\n/g, '<br>')

/** 按模型真实字段建空表，写入正反面与 extras（音频/图片/来源/笔记），避免缺字段导致 addNote 失败 */
export const buildAnkiFields = (
  modelFields: string[],
  frontField: string,
  backField: string,
  front: string,
  back: string,
  extras: Record<string, string> = {}
): Record<string, string> => {
  // 部分 AnkiConnect 兼容实现不支持 modelFieldNames，返回 null 时按空字段表处理
  const names = Array.isArray(modelFields) ? modelFields : []
  const fields: Record<string, string> = {}
  for (const name of names) {
    fields[name] = ''
  }
  if (names.includes(frontField)) {
    fields[frontField] = toFieldHtml(front)
  }
  if (names.includes(backField)) {
    fields[backField] = toFieldHtml(back)
  }
  for (const [field, value] of Object.entries(extras)) {
    if (value && names.includes(field)) {
      fields[field] = value
    }
  }
  return fields
}
