import { memo, useEffect, useRef, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import {
  playAbcSequence,
  prepareAbcPlayback,
  startAbcRecording,
  stopAbcRecording,
} from '../../services/abcPlayback.js'
import { showToast } from '../base/toastState.js'

/** 可渲染代码块的语言：格式名与库名一一对应 */
export type RenderLang =
  | 'p5'
  | 'd3'
  | 'echarts'
  | 'three'
  | 'paper'
  | 'jscad'
  | 'abc'
  | 'alphatab'
  | 'mathjs'
  | 'jsxgraph'
  | 'svg'

/**
 * 可视化代码块渲染：运行在 sandboxed iframe（anim.html 运行时页）中。
 * 流式期间只显示状态文本——可视化无法渲染半截代码，结束后才执行。
 */
export type RenderControls = {
  screenshot?: () => void
  record?: () => void
  play?: () => void
}

export const RenderDiagram = memo(function RenderDiagram({
  code,
  lang,
  loading = false,
  onControls,
  onCapture,
}: {
  code: string
  lang: RenderLang
  loading?: boolean
  /** 运行时就绪后回传父页可控动作（截图 / 录制 / 乐谱播放），供代码块标题栏按钮使用 */
  onControls?: (controls: RenderControls) => void
  /** 截图 / 录制完成后回传渲染内容（url 为 dataURL），供悬浮框展示与保存 */
  onCapture?: (capture: { url: string; filename: string; isVideo: boolean }) => void
}) {
  const t = useTranslate()
  const [error, setError] = useState<string | null>(null)
  const [frameHeight, setFrameHeight] = useState(384)
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const okRef = useRef(false)
  const controlsRef = useRef(onControls)
  controlsRef.current = onControls
  const captureRef = useRef(onCapture)
  captureRef.current = onCapture
  const abcSequenceRef = useRef<unknown>(null)
  const abcPlayBusyRef = useRef(false)
  // abc 音频录制进行中（闭包内状态，避免组件重渲染影响 MediaRecorder）
  const abcRecordingRef = useRef(false)

  useEffect(() => {
    okRef.current = false
    abcSequenceRef.current = null
    setError(null)
    setFrameHeight(384)
    if (loading) {
      return
    }
    const iframe = iframeRef.current
    if (!iframe) {
      return
    }
    const sendMessage = (message: Record<string, unknown>) => {
      iframe.contentWindow?.postMessage(message, '*')
    }
    // abc 音频录制在父页完成（音频图与 MediaRecorder 都在这里），不在 iframe 内
    const abcRecord = () => {
      if (abcRecordingRef.current) {
        abcRecordingRef.current = false
        void stopAbcRecording()
          .then((capture) => captureRef.current?.(capture))
          .catch(() => showToast({ key: 'abcRecordFailed' }))
        return
      }
      void startAbcRecording(abcSequenceRef.current)
        .then(() => {
          abcRecordingRef.current = true
        })
        .catch(() => showToast({ key: 'abcRecordFailed' }))
    }

    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframe.contentWindow) {
        return
      }
      const data = event.data as {
        type?: string
        state?: string
        message?: string
        height?: number
        download?: { url: string; filename: string }
        isVideo?: boolean
        stack?: string
        sequence?: unknown
      } | null
      // 运行时页上报就绪后才下发代码；父页禁止直接读跨源 iframe 的 document
      if (data?.type === 'render-ready') {
        sendMessage({ type: 'render-run', lang, code })
        controlsRef.current?.({
          screenshot: () => sendMessage({ type: 'render-screenshot' }),
          ...(lang === 'abc'
            ? { record: abcRecord }
            : lang === 'p5' ||
                lang === 'three' ||
                lang === 'jscad' ||
                lang === 'paper' ||
                lang === 'echarts'
              ? { record: () => sendMessage({ type: 'render-record', action: 'toggle' }) }
              : {}),
          ...(lang === 'abc'
            ? {
                play: () => {
                  if (abcPlayBusyRef.current) {
                    return
                  }
                  abcPlayBusyRef.current = true
                  void playAbcSequence(abcSequenceRef.current)
                    .catch(() => showToast({ key: 'abcPlaybackFailed' }))
                    .finally(() => {
                      abcPlayBusyRef.current = false
                    })
                },
              }
            : {}),
        })
        return
      }
      if (data?.type === 'render-size' && typeof data.height === 'number' && data.height > 0) {
        setFrameHeight(data.height)
        return
      }
      if (data?.type === 'render-sequence') {
        abcSequenceRef.current = data.sequence
        // 音序到手后预热模块，播放点击时只做用户手势内的音频初始化
        void prepareAbcPlayback().catch(() => undefined)
        return
      }
      if (data?.type === 'render-data') {
        if (data.download) {
          captureRef.current?.({
            url: data.download.url,
            filename: data.download.filename,
            isVideo: data.isVideo === true,
          })
        }
        return
      }
      if (data?.type !== 'render-status') {
        return
      }
      if (data.state === 'error') {
        setError((data.message || 'error') + (data.stack ? ' | ' + data.stack : ''))
      } else {
        okRef.current = true
      }
    }
    window.addEventListener('message', onMessage)
    // 看门狗：运行时页内死循环无法自行报错，超时由父页报错
    const watchdog = setTimeout(() => {
      if (!okRef.current) {
        setError('timeout')
      }
    }, 15000)
    return () => {
      window.removeEventListener('message', onMessage)
      clearTimeout(watchdog)
    }
  }, [code, lang, loading])

  if (loading || !code.trim()) {
    return (
      <div className="md-mermaid-status" role="status">
        {t('renderLoading')}
      </div>
    )
  }
  if (error) {
    return (
      <div className="md-mermaid-status md-render-error" role="status">
        {t('renderFailed')}
        {error === 'timeout' ? t('renderTimeout') : error}
      </div>
    )
  }
  return (
    <div className="md-render-frame">
      {/* key 含 code：代码变化时重建 iframe，天然清理旧动画与死循环 */}
      <iframe
        key={code}
        ref={iframeRef}
        sandbox="allow-scripts allow-downloads"
        allow="autoplay"
        src="anim.html"
        style={{ height: frameHeight }}
        title={t('renderTabP5')}
      />
    </div>
  )
})
