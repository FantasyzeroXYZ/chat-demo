import type { MidiBuffer } from 'abcjs'

/**
 * 乐谱播放放在父页面执行。
 *
 * 渲染 iframe 是 sandbox="allow-scripts"（不透明源），abcjs 用 XHR 拉音源会被跨源策略拦截；
 * 父页面与静态资源同源，能正常读取本地 soundfonts，同时播放由真实点击直接触发，
 * 不存在 postMessage 丢失用户手势的问题。iframe 只负责把已经解析好的音序传过来。
 */

type AbcModule = typeof import('abcjs')

export type AbcCapture = { url: string; filename: string; isVideo: boolean }

let modulePromise: Promise<AbcModule> | null = null
let activeSynth: MidiBuffer | null = null
// 录制链路：路由节点把 abcjs 的输出同时送到扬声器与录制流
let routerGain: GainNode | null = null
let streamDest: MediaStreamAudioDestinationNode | null = null
let recorder: MediaRecorder | null = null

/** 渲染完成后提前加载 abcjs，播放时不再等待模块下载 */
export const prepareAbcPlayback = (): Promise<AbcModule> => {
  modulePromise ??= import('abcjs')
  return modulePromise
}

/**
 * 在 AudioContext 实例上安装输出路由：abcjs 把音源 connect 到 context.destination，
 * 这里把 destination 指向一个增益节点，同时连到扬声器和录制流。
 * 只在第一次播放时安装一次；getter 保持可配置，便于卸载时还原。
 */
const ensureRecordRouter = (context: AudioContext): void => {
  if (routerGain) {
    return
  }
  const dest = context.createMediaStreamDestination()
  const gain = context.createGain()
  gain.connect(context.destination)
  gain.connect(dest)
  try {
    Object.defineProperty(context, 'destination', {
      configurable: true,
      get: () => gain,
    })
  } catch {
    // 个别浏览器 destination 属性不可覆盖时放弃录制能力，不影响播放
    return
  }
  routerGain = gain
  streamDest = dest
}

/** 播放（或停止）一段已经解析好的乐谱音序 */
export const playAbcSequence = async (sequence: unknown): Promise<void> => {
  if (!sequence) {
    throw new Error('乐谱数据不可用')
  }
  const ABCJS = await prepareAbcPlayback()
  // 必须在用户手势内完成 AudioContext 创建/恢复，因此同步放在 awaited import 之后的第一步
  if (!ABCJS.synth.supportsAudio()) {
    throw new Error('当前浏览器不支持音频播放')
  }
  const context = ABCJS.synth.activeAudioContext()
  if (context?.state === 'suspended') {
    void context.resume()
  }
  if (activeSynth?.getIsRunning()) {
    activeSynth.stop()
    return
  }
  // file:// 下 XHR 无法读取本地文件，退回带 CORS 的公共音源；其余场景使用随 dist 一起分发的本地音源
  const soundFontUrl =
    window.location.protocol === 'file:'
      ? 'https://paulrosen.github.io/midi-js-soundfonts/abcjs/'
      : 'soundfonts/'
  const synth = new ABCJS.synth.CreateSynth()
  await synth.init({ sequence: sequence as never, options: { soundFontUrl } })
  await synth.prime()
  ensureRecordRouter(context)
  activeSynth = synth
  synth.start()
}

const blobToDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => resolve(reader.result as string)
    reader.onerror = () => reject(new Error('读取录制数据失败'))
    reader.readAsDataURL(blob)
  })

let currentChunks: Blob[] = []

/**
 * 开始乐谱音频录制：未在播放时先自动开始播放，再从音频图抓流。
 * 缺少录制流（浏览器不支持 destination 覆写）时抛错。
 */
export const startAbcRecording = async (sequence: unknown): Promise<void> => {
  if (recorder) {
    return
  }
  // 先保证播放已启动（未播放则自动开始），路由节点在播放时安装
  if (!activeSynth?.getIsRunning()) {
    await playAbcSequence(sequence)
    if (!activeSynth?.getIsRunning()) {
      throw new Error('乐谱播放未能启动')
    }
  }
  if (!streamDest) {
    throw new Error('当前浏览器不支持音频录制')
  }
  const mediaRecorder = new MediaRecorder(streamDest.stream, { mimeType: 'audio/webm' })
  currentChunks = []
  mediaRecorder.ondataavailable = (event) => {
    if (event.data.size > 0) {
      currentChunks.push(event.data)
    }
  }
  mediaRecorder.start()
  recorder = mediaRecorder
}

/** 停止乐谱音频录制并返回 webm 数据；同时停止播放 */
export const stopAbcRecording = (): Promise<AbcCapture> =>
  new Promise((resolve, reject) => {
    const current = recorder
    if (!current) {
      reject(new Error('当前没有进行中的乐谱录制'))
      return
    }
    current.onstop = () => {
      void (async () => {
        const chunks = currentChunks
        currentChunks = []
        recorder = null
        activeSynth?.stop()
        try {
          const blob = new Blob(chunks, { type: 'audio/webm' })
          const url = await blobToDataUrl(blob)
          resolve({ url, filename: 'render.webm', isVideo: true })
        } catch (error) {
          reject(error instanceof Error ? error : new Error(String(error)))
        }
      })()
    }
    current.stop()
  })
