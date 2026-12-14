import { create } from 'zustand'
import type { TranslationMessage } from '../../i18n/index.js'
import { ApiError } from '../api/client.js'
import { classifyApiError } from '../api/errors.js'
import { synthesize, TTS_SAMPLE_RATE } from '../api/speech.js'
import { LanServiceError, lanErrorDetail } from '../lan.js'
import { splitTtsText, synthesizeMultiTts } from '../multiTts.js'
import { useSettings } from '../settings.js'

/**
 * 朗读：同一时间只读一条回复。
 * 在线引擎请求裸 PCM 流边收边播；MultiTTS 取回 WAV，流式模式下分句边合成边播。
 * 状态：loading（已请求、未出声）→ playing → 结束回到 idle。
 */
export type ReadAloudStatus = 'idle' | 'loading' | 'playing'

type ReadAloudState = {
  /** 正在朗读的回复 id */
  messageId: string | null
  status: ReadAloudStatus
}

type Playback = {
  controller: AbortController
  context?: AudioContext
  /** MultiTTS 双元素轮换：主元素播放中，备用元素预载下一句 */
  audio?: HTMLAudioElement
  standbyAudio?: HTMLAudioElement
  objectUrl?: string
  standbyObjectUrl?: string
}

export const useReadAloud = create<ReadAloudState>(() => ({ messageId: null, status: 'idle' }))

/** 首帧前多缓冲一点，减少网络抖动造成的断续 */
const START_DELAY = 0.1

let current: Playback | null = null

const finish = (controller: AbortController) => {
  if (current?.controller !== controller) {
    return
  }
  const { context, audio, standbyAudio, objectUrl, standbyObjectUrl } = current
  for (const [el, url] of [
    [audio, objectUrl],
    [standbyAudio, standbyObjectUrl],
  ] as const) {
    if (el) {
      // 先摘掉回调：清空 src 会触发 error 事件，否则播放成功后会再报一次失败
      el.onended = null
      el.onerror = null
      el.pause()
      el.removeAttribute('src')
    }
    if (url) {
      URL.revokeObjectURL(url)
    }
  }
  if (context) {
    void context.close()
  }
  current = null
  useReadAloud.setState({ messageId: null, status: 'idle' })
}

/** 停止当前朗读（发送、停止生成、切换会话等场景调用） */
export const stopReadAloud = () => {
  if (current) {
    const { controller } = current
    controller.abort()
    finish(controller)
  }
}

/** 16-bit 小端 PCM 转成 Float32；奇数字节留到下一段 */
const toFloat32 = (bytes: Uint8Array) => {
  const samples = new Float32Array(bytes.length >> 1)
  const view = new DataView(bytes.buffer, bytes.byteOffset, samples.length * 2)
  for (let i = 0; i < samples.length; i++) {
    samples[i] = view.getInt16(i * 2, true) / 0x8000
  }
  return samples
}

export const describeReadAloudError = (error: unknown): TranslationMessage | string => {
  if (error instanceof LanServiceError) {
    return { key: 'lanServiceFailed', params: { message: lanErrorDetail(error) } }
  }
  if (error instanceof ApiError && error.kind === 'protocol') {
    return error.message
  }
  // 400 表示这段正文服务端无法合成，与其余失败区分开
  if (error instanceof ApiError && error.status === 400) {
    return { key: 'ttsUnavailable' }
  }
  switch (classifyApiError(error)) {
    case 'unauthorized':
      return { key: 'apiKeyInvalidRetry' }
    case 'insufficientBalance':
      return { key: 'insufficientBalance' }
    case 'rateLimited':
      return { key: 'rateLimited' }
    default:
      return { key: 'ttsFailed' }
  }
}

/** 等待 Audio 元素解码就绪再播放，避免开头截断；超时兜底放行 */
const waitForReady = (el: HTMLAudioElement, timeoutMs: number) =>
  new Promise<void>((resolve) => {
    if (el.readyState >= 3) {
      resolve()
      return
    }
    const done = () => {
      clearTimeout(timer)
      el.removeEventListener('canplaythrough', done)
      el.removeEventListener('error', done)
      resolve()
    }
    const timer = setTimeout(done, timeoutMs)
    el.addEventListener('canplaythrough', done)
    el.addEventListener('error', done)
  })

/**
 * MultiTTS：流式模式按句流水线播放——双 Audio 元素轮换，A 播放时 B 预载下一句，
 * 并预取下下句兜底（参考 TrackReader 的 HttpTtsProvider）；关闭时整段一次合成。
 * MultiTTS 的 /forward 整段返回（实测 ttfb≈total），句子级流水线已是体验上限。
 */
const startMultiTts = (
  messageId: string,
  text: string,
  controller: AbortController,
  onError: (error: unknown) => void
) => {
  const { lan } = useSettings.getState()
  const target = { host: lan.multiTtsHost, port: lan.multiTtsPort }
  const options = { voice: lan.multiTtsVoice || undefined, volume: lan.multiTtsVolume }
  const segments = lan.streamTts ? splitTtsText(text) : [text]
  const audio = new Audio()
  const standbyAudio = new Audio()
  audio.preload = 'auto'
  standbyAudio.preload = 'auto'
  current = { controller, audio, standbyAudio }
  useReadAloud.setState({ messageId, status: 'loading' })

  void (async () => {
    try {
      if (segments.length === 0) {
        finish(controller)
        return
      }
      // MultiTTS 偶发返回 44 字节空 WAV，重试一次再判失败
      const synthesize = async (index: number): Promise<Blob> => {
        for (let attempt = 0; ; attempt++) {
          try {
            return await synthesizeMultiTts(segments[index], target, options, controller.signal)
          } catch (error) {
            if (
              attempt > 0 ||
              !(error instanceof LanServiceError) ||
              error.detail !== 'empty audio'
            ) {
              throw error
            }
          }
        }
      }
      const pending: (Promise<Blob> | undefined)[] = []
      const startSynth = (index: number) => {
        if (index < segments.length && !pending[index]) {
          pending[index] = synthesize(index)
          void pending[index]?.catch(() => {})
        }
      }
      const urls: (string | undefined)[] = []
      const preloads: (Promise<void> | undefined)[] = []
      const preload = (index: number, blob: Blob) =>
        (preloads[index] ??= (async () => {
          const el = index % 2 === 0 ? audio : standbyAudio
          const previous = urls[index % 2]
          const url = URL.createObjectURL(blob)
          urls[index % 2] = url
          if (current) {
            if (index % 2 === 0) {
              current.objectUrl = url
            } else {
              current.standbyObjectUrl = url
            }
          }
          if (previous && previous !== url) {
            URL.revokeObjectURL(previous)
          }
          el.src = url
          await waitForReady(el, 6000)
        })())
      const play = (el: HTMLAudioElement) =>
        new Promise<void>((resolve, reject) => {
          el.onended = () => resolve()
          el.onerror = () => reject(new LanServiceError('audio playback failed'))
          void el.play().then(() => {
            if (
              current?.controller === controller &&
              useReadAloud.getState().status === 'loading'
            ) {
              useReadAloud.setState({ status: 'playing' })
            }
          }, reject)
        })
      startSynth(0)
      startSynth(1)
      for (let index = 0; index < segments.length; index++) {
        if (controller.signal.aborted || current?.controller !== controller) {
          return
        }
        const task = pending[index]
        if (!task) {
          return
        }
        const blob = await task
        startSynth(index + 2)
        if (controller.signal.aborted || current?.controller !== controller) {
          return
        }
        // 下一句合成完成即预载进备用元素，与当前播放并行，切句无缝衔接
        if (index + 1 < segments.length) {
          void pending[index + 1]?.then(
            (next) => preload(index + 1, next),
            () => {}
          )
        }
        await preload(index, blob)
        const el = index % 2 === 0 ? audio : standbyAudio
        await play(el)
      }
      finish(controller)
    } catch (error) {
      // 已结束或已停止时不再向外报错，避免「成功之后又提示失败」
      if (!controller.signal.aborted && current?.controller === controller) {
        finish(controller)
        onError(error)
      }
    }
  })()
}

/**
 * 开始朗读一条回复的正文；同一条正在朗读时调用等于停止。
 * 必须在点击事件中同步调用：AudioContext / Audio.play 需要用户手势才能出声。
 */
export const toggleReadAloud = (
  messageId: string,
  text: string,
  onError: (error: unknown) => void
) => {
  const reading = useReadAloud.getState().messageId
  stopReadAloud()
  if (reading === messageId) {
    return
  }
  const controller = new AbortController()
  // 音色与引擎在开始朗读时读取，设置中切换后下一次朗读生效
  const { apiKey, ttsVoice, lan } = useSettings.getState()
  if (lan.ttsProvider === 'multitts') {
    startMultiTts(messageId, text, controller, onError)
    return
  }
  const context = new AudioContext({ sampleRate: TTS_SAMPLE_RATE })
  current = { controller, context }
  useReadAloud.setState({ messageId, status: 'loading' })

  void (async () => {
    let nextTime = 0
    let lastSource: AudioBufferSourceNode | null = null
    let rest = new Uint8Array(0)
    try {
      const stream = await synthesize(apiKey ?? '', text, ttsVoice, controller.signal)
      const reader = stream.getReader()
      controller.signal.addEventListener('abort', () => void reader.cancel().catch(() => {}))
      for (;;) {
        const { done, value } = await reader.read()
        if (done) {
          break
        }
        const bytes = new Uint8Array(rest.length + value.length)
        bytes.set(rest)
        bytes.set(value, rest.length)
        const samples = toFloat32(bytes)
        rest = bytes.slice(samples.length * 2)
        if (samples.length === 0) {
          continue
        }
        const buffer = context.createBuffer(1, samples.length, TTS_SAMPLE_RATE)
        buffer.copyToChannel(samples, 0)
        const source = context.createBufferSource()
        source.buffer = buffer
        source.connect(context.destination)
        // 网络慢于播放时从当前时间续上，不补播过去的时间
        nextTime = Math.max(nextTime, context.currentTime + (lastSource ? 0 : START_DELAY))
        source.start(nextTime)
        nextTime += buffer.duration
        lastSource = source
        if (useReadAloud.getState().status === 'loading') {
          useReadAloud.setState({ status: 'playing' })
        }
      }
      if (lastSource) {
        lastSource.onended = () => finish(controller)
      } else {
        finish(controller)
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        finish(controller)
        onError(error)
      }
    }
  })()
}
