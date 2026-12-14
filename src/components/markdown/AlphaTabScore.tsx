import { memo, useEffect, useRef, useState } from 'react'
import type { AlphaTabApi } from '@coderline/alphatab'
import { useTranslate } from '../../i18n/index.js'
import type { RenderControls } from './RenderDiagram.js'

/**
 * alphaTab 乐谱（alphaTex 文本）：五线谱/六线谱渲染 + alphaSynth 播放。
 *
 * alphaTex 是声明式记谱数据（不是可执行代码），因此直接渲染在父页面，
 * 不走 sandboxed iframe——字体与音源加载在同源下不会被 CORS 拦截。
 */
export const AlphaTabScore = memo(function AlphaTabScore({
  code,
  loading = false,
  onControls,
}: {
  code: string
  loading?: boolean
  /** 就绪后回传播放控制，供代码块标题栏按钮使用 */
  onControls?: (controls: RenderControls) => void
}) {
  const t = useTranslate()
  const hostRef = useRef<HTMLDivElement>(null)
  const apiRef = useRef<AlphaTabApi | null>(null)
  const controlsRef = useRef(onControls)
  controlsRef.current = onControls
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setError(null)
    if (loading || !code.trim()) {
      return
    }
    let disposed = false
    void (async () => {
      const host = hostRef.current
      if (!host) {
        return
      }
      try {
        const { AlphaTabApi } = await import('@coderline/alphatab')
        if (disposed) {
          return
        }
        const api = new AlphaTabApi(host, {
          core: { useWorkers: false },
          player: {
            // PlayerMode.EnabledSynthesizer
            playerMode: 2,
            // AudioWorklet 依赖 worklet 资源文件（bundling 下路径不可靠），改用 ScriptProcessor 输出
            outputMode: 1,
            soundFont: 'soundfont/sonivox.sf3',
            scrollElement: host,
            enableCursor: true,
          },
        })
        api.tex(code)
        apiRef.current = api
        // DEBUG
        ;((window as unknown as Record<string, unknown>).__atApis as unknown[]) ??= []
        ;(window as unknown as Record<string, unknown[]>).__atApis.push(api)
        controlsRef.current?.({
          play: () => {
            // PlayerState.Playing = 1
            if (api.playerState === 1) {
              api.pause()
            } else {
              api.play()
            }
          },
        })
      } catch (e) {
        if (!disposed) {
          setError(e instanceof Error ? e.message : String(e))
        }
      }
    })()
    return () => {
      disposed = true
      try {
        apiRef.current?.destroy()
      } catch {
        // 卸载竞态时 destroy 可能报错，忽略
      }
      apiRef.current = null
    }
  }, [code, loading])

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
        {error}
      </div>
    )
  }
  return (
    <div
      className="md-alphatab-frame"
      style={{
        width: '100%',
        background: '#ffffff',
        padding: '12px',
        textAlign: 'left',
      }}
      ref={hostRef}
    />
  )
})
