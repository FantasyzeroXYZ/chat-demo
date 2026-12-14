import { synthesize, TTS_SAMPLE_RATE } from './api/speech.js'
import { ankiStoreMediaFile } from './anki.js'
import type { LanTarget } from './lan.js'
import { renderMermaid } from './markdown/mermaid.js'
import { stripMarkdownForTts, synthesizeMultiTts } from './multiTts.js'
import { useSettings } from './settings.js'

export type MediaFile = { filename: string; data?: string; url?: string }

const utf8Base64 = (bytes: Uint8Array): string => {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

const blobBase64 = async (blob: Blob): Promise<string> =>
  utf8Base64(new Uint8Array(await blob.arrayBuffer()))

/** 裸 16-bit 单声道 PCM 包上 44 字节 WAV 头 */
export const wavFromPcm = (pcm: Uint8Array, sampleRate: number): Blob => {
  const header = new Uint8Array(44)
  const view = new DataView(header.buffer)
  const write = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) {
      view.setUint8(offset + i, text.charCodeAt(i))
    }
  }
  write(0, 'RIFF')
  view.setUint32(4, 36 + pcm.length, true)
  write(8, 'WAVE')
  write(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  write(36, 'data')
  view.setUint32(40, pcm.length, true)
  return new Blob([header.buffer, pcm.buffer as ArrayBuffer], { type: 'audio/wav' })
}

/** 按当前朗读引擎合成回答音频，返回可直接写进 Anki 媒体库的文件 */
export const synthesizeCardAudio = async (
  text: string,
  signal?: AbortSignal
): Promise<MediaFile> => {
  const { apiKey, ttsVoice, lan } = useSettings.getState()
  const clean = stripMarkdownForTts(text)
  const blob =
    lan.ttsProvider === 'multitts'
      ? await synthesizeMultiTts(
          clean,
          { host: lan.multiTtsHost, port: lan.multiTtsPort },
          { voice: lan.multiTtsVoice || undefined, volume: lan.multiTtsVolume },
          signal
        )
      : await (async () => {
          const stream = await synthesize(
            apiKey ?? '',
            clean,
            ttsVoice,
            signal ?? AbortSignal.timeout(60_000)
          )
          const chunks: Uint8Array[] = []
          const reader = stream.getReader()
          for (;;) {
            const { done, value } = await reader.read()
            if (done) {
              break
            }
            chunks.push(value)
          }
          const total = chunks.reduce((sum, part) => sum + part.length, 0)
          const pcm = new Uint8Array(total)
          let offset = 0
          for (const part of chunks) {
            pcm.set(part, offset)
            offset += part.length
          }
          return wavFromPcm(pcm, TTS_SAMPLE_RATE)
        })()
  const filename = `chat-anki-${Date.now()}.wav`
  await ankiStoreMediaFile(
    { host: lan.ankiHost, port: lan.ankiPort },
    {
      filename,
      data: await blobBase64(blob),
    },
    signal
  )
  return { filename }
}

/** 收集回答里的图片：Markdown 图片用 url 交给 Anki 下载，Mermaid 代码块渲染成 SVG */
export const collectCardImages = async (text: string): Promise<MediaFile[]> => {
  const files: MediaFile[] = []
  const seen = new Set<string>()
  const imagePattern = /!\[[^\]]*\]\((https?:\/\/[^)\s]+)[^)]*\)/g
  for (const match of text.matchAll(imagePattern)) {
    const url = match[1]
    if (seen.has(url)) {
      continue
    }
    seen.add(url)
    const ext = (url.split('?')[0].match(/\.(\w{2,5})$/)?.[1] ?? 'png').toLowerCase()
    files.push({ filename: `chat-anki-img-${files.length + 1}.${ext}`, url })
  }
  const mermaidPattern = /```mermaid\r?\n([\s\S]*?)```/g
  for (const match of text.matchAll(mermaidPattern)) {
    const svg = await renderMermaid(match[1], false, () => false)
    if (svg) {
      files.push({
        filename: `chat-anki-diagram-${files.length + 1}.svg`,
        data: utf8Base64(new TextEncoder().encode(svg)),
      })
    }
  }
  return files
}

/** 上传图片到 Anki 媒体库并返回字段 HTML（<img> 列表） */
export const storeCardImages = async (
  text: string,
  target: LanTarget,
  signal?: AbortSignal
): Promise<string> => {
  const files = await collectCardImages(text)
  const parts: string[] = []
  for (const file of files) {
    await ankiStoreMediaFile(target, file, signal)
    parts.push(`<img src="${file.filename}">`)
  }
  return parts.join('<br>')
}

const VIDEO_EXTENSIONS = 'mp4|webm|mkv|mov|avi|m4v'

/** 收集回答里的视频：直取现有视频 URL 交给 Anki 下载，不做转换 */
export const collectCardVideos = (text: string): MediaFile[] => {
  const files: MediaFile[] = []
  const seen = new Set<string>()
  const videoPattern = new RegExp(`(https?:\\/\\/[^)\\s"<>]+\\.(${VIDEO_EXTENSIONS})(\\?[^)\\s]*)?)`, 'gi')
  for (const match of text.matchAll(videoPattern)) {
    const url = match[1]
    if (seen.has(url)) {
      continue
    }
    seen.add(url)
    const ext = (url.split('?')[0].match(/\.(\w{2,5})$/)?.[1] ?? 'mp4').toLowerCase()
    files.push({ filename: `chat-anki-video-${files.length + 1}.${ext}`, url })
  }
  return files
}

/** 转存视频到 Anki 媒体库并返回字段内容（[sound:] 标签，Anki 桌面端可播放视频） */
export const storeCardVideos = async (
  text: string,
  target: LanTarget,
  signal?: AbortSignal
): Promise<string> => {
  const files = collectCardVideos(text)
  const parts: string[] = []
  for (const file of files) {
    await ankiStoreMediaFile(target, file, signal)
    parts.push(`[sound:${file.filename}]`)
  }
  return parts.join('')
}
