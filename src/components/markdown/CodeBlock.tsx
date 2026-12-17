import clsx from 'clsx'
import { useTranslate } from '../../i18n/index.js'
import { memo, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import Prism from 'prismjs'
import {
  getHighlightLang,
  isHighlightLoaded,
  loadHighlight,
} from '../../services/markdown/highlight.js'
import { namedDownload, splitInfoString } from '../../services/markdown/previewName.js'
import {
  IconCameraOutline16,
  IconCheckOutline16,
  IconCopyOutline16,
  IconDownloadOutline16,
  IconPlayOutline16,
  IconRecordOutline16,
} from '../base/icons.js'
import { showToast } from '../base/toastState.js'
import { copyText } from '../../utils/clipboard.js'
import { AlphaTabScore } from './AlphaTabScore.js'
import { SvgDiagram, svgDownloadName } from './SvgDiagram.js'
import { MermaidDiagram } from './MermaidDiagram.js'
import { RenderDiagram, type RenderControls, type RenderLang } from './RenderDiagram.js'
import { MakeCardButton } from '../messages/MakeCardButton.js'
import { CollectButton } from '../messages/CollectButton.js'
import { Button } from '../base/Button.js'
import { IconButton } from '../base/IconButton.js'
import { Modal } from '../base/Modal.js'

/** 各渲染语言的页签文案 */
const RENDER_TAB_KEYS: Record<
  RenderLang,
  | 'renderTabP5'
  | 'renderTabD3'
  | 'renderTabEcharts'
  | 'renderTabThree'
  | 'renderTabPaper'
  | 'renderTabJscad'
  | 'renderTabMathjs'
  | 'renderTabMusic'
  | 'renderTabAlphatab'
  | 'renderTabGeometry'
  | 'renderTabSvg'
> = {
  p5: 'renderTabP5',
  d3: 'renderTabD3',
  echarts: 'renderTabEcharts',
  three: 'renderTabThree',
  paper: 'renderTabPaper',
  jscad: 'renderTabJscad',
  mathjs: 'renderTabMathjs',
  abc: 'renderTabMusic',
  alphatab: 'renderTabAlphatab',
  jsxgraph: 'renderTabGeometry',
  svg: 'renderTabSvg',
}
import styles from './CodeBlock.module.css'

/** 代码块标题栏：左侧语言名，右侧复制与预览操作 */
const CodeInfoRow = ({
  code,
  infostring,
  previewName,
  showDiagram,
  onToggleDiagram,
  diagramLabel,
  controls,
  isRender,
  isAbc,
  isAlphaTab,
  isSvg,
  mermaidSvg,
  isAnimated,
  recording,
  onToggleRecording,
}: {
  code: string
  infostring: string
  /** AI 为预览起的名称（来自 info string），用于下载命名 */
  previewName: string
  showDiagram: boolean
  onToggleDiagram?: () => void
  /** 可渲染代码块的第一页签文案；缺省用 mermaid 文案 */
  diagramLabel?: string
  /** 运行时就绪后的截图 / 录制 / 播放控制（与复制键同一排、同样式） */
  controls?: RenderControls
  isRender?: boolean
  isAbc?: boolean
  /** alphaTab 乐谱：播放走运行时页 alphaSynth */
  isAlphaTab?: boolean
  /** SVG：标题栏右侧提供下载按钮 */
  isSvg?: boolean
  /** Mermaid 渲染后的 SVG（非空时提供下载按钮） */
  mermaidSvg?: string
  /** 画布动画格式：支持录制 */
  isAnimated?: boolean
  recording?: boolean
  onToggleRecording?: () => void
}) => {
  const t = useTranslate()
  const [copied, setCopied] = useState(false)
  const svgFilename = namedDownload(previewName, svgDownloadName(code), 'svg')
  const downloadText = (content: string, filename: string, mime: string) => {
    try {
      const url = URL.createObjectURL(new Blob([content], { type: mime }))
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      link.style.display = 'none'
      // 挂到 DOM 再点，兼容要求链接已挂载的浏览器；下载是异步启动的，
      // 必须延迟释放 blob URL，否则浏览器还没读完内容就已被 revoke，文件会空白/破损。
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
    } catch {
      showToast({ key: 'svgDownloadFailed' })
    }
  }
  return (
    <div className={styles.container}>
      {onToggleDiagram ? (
        <div className="md-code-block-switch" aria-label={t('mermaidSwitchLabel')}>
          <button
            type="button"
            className={styles.button}
            aria-pressed={showDiagram}
            onClick={() => !showDiagram && onToggleDiagram()}
          >
            {diagramLabel ?? t('mermaidDiagram')}
          </button>
          <button
            type="button"
            className={styles.button}
            aria-pressed={!showDiagram}
            onClick={() => showDiagram && onToggleDiagram()}
          >
            {t('mermaidCode')}
          </button>
        </div>
      ) : (
        <span className={styles.name}>{infostring}</span>
      )}
      {/* 右侧按钮组：只显示实际可用的按钮，紧凑相邻（播放 / 截图 / 录制 / 制卡 / 复制） */}
      <div className={styles.actions}>
        {isRender ? (
          <>
            {(isAbc || isAlphaTab) && controls?.play ? (
              <button
                type="button"
                className={clsx(styles.button, styles.iconOnly)}
                aria-label={t('renderPlay')}
                title={t('renderPlay')}
                onClick={controls.play}
              >
                <IconPlayOutline16 />
              </button>
            ) : null}
            {controls?.screenshot ? (
              <button
                type="button"
                className={clsx(styles.button, styles.iconOnly)}
                aria-label={t('renderScreenshot')}
                title={t('renderScreenshot')}
                onClick={controls.screenshot}
              >
                <IconCameraOutline16 />
              </button>
            ) : null}
            {isAnimated && controls?.record ? (
              <IconButton
                icon={<IconRecordOutline16 />}
                tooltip={recording ? t('renderRecordStop') : t('renderRecord')}
                onClick={onToggleRecording}
              />
            ) : null}
            {isSvg ? (
              <IconButton
                icon={<IconDownloadOutline16 />}
                tooltip={t('svgDownloadNamed', { name: svgFilename })}
                onClick={() =>
                  downloadText(code, svgFilename, 'image/svg+xml;charset=utf-8')
                }
              />
            ) : null}
            <MakeCardButton front={code} back={code} />
          </>
        ) : null}
        <CollectButton content={code} />
        {mermaidSvg ? (
          <IconButton
            icon={<IconDownloadOutline16 />}
            tooltip={t('svgDownloadNamed', {
              name: namedDownload(previewName, 'mermaid', 'svg'),
            })}
            onClick={() =>
              downloadText(
                mermaidSvg,
                namedDownload(previewName, 'mermaid', 'svg'),
                'image/svg+xml;charset=utf-8'
              )
            }
          />
        ) : null}
        <IconButton
          icon={copied ? <IconCheckOutline16 /> : <IconCopyOutline16 />}
          tooltip={copied ? t('copied') : t('copy')}
          onClick={async () => {
            if (!(await copyText(code))) {
              showToast({ key: 'copyFailed' })
              return
            }
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          }}
        />
      </div>
    </div>
  )
}

/** 代码块：语言包按需加载，不支持或尚未加载的语言按纯文本显示 */
export const CodeBlock = memo(function CodeBlock({
  code,
  infostring,
  loading = false,
}: {
  code: string
  infostring: string
  loading?: boolean
}) {
  const { lang: infoLang, name: previewName } = splitInfoString(infostring)
  const isMermaid = infoLang.toLowerCase() === 'mermaid'
  const lowerLang = infoLang.toLowerCase()
  // 可渲染格式与库名一一对应。
  // 容错模型常见的标签变体：p5.js / p5js / d3.js / d3js；
  // 旧规范生成的 ```anim 按 p5 兼容渲染（迁移期兜底，新提示词不再输出该名字）
  const renderLang: RenderLang | null =
    lowerLang === 'p5' || lowerLang === 'p5.js' || lowerLang === 'p5js' || lowerLang === 'anim'
      ? 'p5'
      : lowerLang === 'd3' || lowerLang === 'd3.js' || lowerLang === 'd3js'
        ? 'd3'
        : lowerLang === 'echarts' || lowerLang === 'echart'
          ? 'echarts'
          : lowerLang === 'three' || lowerLang === 'three.js' || lowerLang === 'threejs'
            ? 'three'
            : lowerLang === 'paper' || lowerLang === 'paperjs'
              ? 'paper'
              : lowerLang === 'jscad' || lowerLang === 'openjscad'
                ? 'jscad'
                : lowerLang === 'mathjs' || lowerLang === 'math.js'
                  ? 'mathjs'
                  : lowerLang === 'abc' || lowerLang === 'music'
                    ? 'abc'
                    : lowerLang === 'alphatab' || lowerLang === 'tab'
                      ? 'alphatab'
                      : lowerLang === 'jsxgraph' || lowerLang === 'geometry'
                        ? 'jsxgraph'
                        : lowerLang === 'svg'
                          ? 'svg'
                          : null
  const isDiagram = isMermaid || renderLang !== null
  // 可编辑代码：流式期间跟随 props.code，用户手动编辑后以其为准，改动实时驱动预览
  const [currentCode, setCurrentCode] = useState(code)
  const editedRef = useRef(false)
  useEffect(() => {
    if (!editedRef.current) {
      setCurrentCode(code)
    }
  }, [code])
  const [showDiagram, setShowDiagram] = useState(true)
  // 截图 / 录制结果悬浮框
  const [capture, setCapture] = useState<{
    url: string
    filename: string
    isVideo: boolean
  } | null>(null)
  const [recording, setRecording] = useState(false)
  // Mermaid 渲染后的 SVG 源码（供标题栏下载按钮使用）
  const [mermaidSvg, setMermaidSvg] = useState('')
  // 切换录制状态并触发实际的录制动作（iframe 抓流或 abc 音频录制）
  const toggleRecording = () => {
    setRecording((value) => !value)
    renderControls.record?.()
  }
  // 运行时就绪后回传的预览控制（下载 / 乐谱播放）
  const [renderControls, setRenderControls] = useState<RenderControls>({})
  // 语言包注册在全局 Prism 上，每次渲染直接判断；加载完成后触发一次重渲染
  const rerender = useReducer((n: number) => n + 1, 0)[1]
  const t = useTranslate()
  const lang = getHighlightLang(infoLang)
  const loaded = lang !== null && isHighlightLoaded(lang)
  useEffect(() => {
    if (lang === null || loaded) {
      return
    }
    let unmounted = false
    loadHighlight(lang).then(() => {
      if (!unmounted) {
        rerender()
      }
    })
    return () => {
      unmounted = true
    }
  }, [lang, loaded, rerender])
  const renderedHtml = useMemo(() => {
    const name = lang !== null && loaded ? lang : 'plaintext'
    return Prism.highlight(currentCode, Prism.languages[name], name)
  }, [currentCode, lang, loaded])
  return (
    <div className="md-code-block">
      <div className="md-code-block-banner">
        <CodeInfoRow
          code={currentCode}
          infostring={infoLang}
          previewName={previewName}
          showDiagram={showDiagram}
          onToggleDiagram={isDiagram ? () => setShowDiagram((show) => !show) : undefined}
          diagramLabel={renderLang ? t(RENDER_TAB_KEYS[renderLang]) : undefined}
          controls={renderControls}
          isRender={renderLang !== null}
          isAbc={renderLang === 'abc'}
          isAlphaTab={renderLang === 'alphatab'}
          isSvg={renderLang === 'svg'}
          mermaidSvg={isMermaid ? mermaidSvg : ''}
          isAnimated={
            renderLang === 'p5' ||
            renderLang === 'three' ||
            renderLang === 'paper' ||
            renderLang === 'jscad' ||
            renderLang === 'echarts' ||
            renderLang === 'abc'
          }
          recording={recording}
          onToggleRecording={toggleRecording}
        />
      </div>
      {isMermaid && showDiagram ? (
        <MermaidDiagram code={currentCode} loading={loading} onSvg={setMermaidSvg} />
      ) : renderLang === 'alphatab' && showDiagram ? (
        // alphaTex 是声明式记谱数据（非可执行代码），直接在父页渲染，无需沙箱 iframe
        <AlphaTabScore code={currentCode} loading={loading} onControls={setRenderControls} />
      ) : renderLang === 'svg' && showDiagram ? (
        // SVG 是声明式标记（非可执行代码），直接在父页预览，无需沙箱 iframe
        <SvgDiagram code={currentCode} loading={loading} />
      ) : renderLang && showDiagram ? (
        <RenderDiagram
          code={currentCode}
          lang={renderLang}
          loading={loading}
          onControls={setRenderControls}
          onCapture={setCapture}
        />
      ) : isDiagram ? (
        // 可渲染块的代码页：直接编辑，编辑内容实时驱动上方预览
        <textarea
          className="md-code-editor"
          aria-label={t('codeEditorLabel')}
          spellCheck={false}
          value={currentCode}
          onChange={(event) => {
            editedRef.current = true
            setCurrentCode(event.target.value)
          }}
        />
      ) : (
        <pre dangerouslySetInnerHTML={{ __html: renderedHtml }}></pre>
      )}
      {capture ? (
        <Modal
          title={capture.isVideo ? t('renderRecordTitle') : t('renderCaptureTitle')}
          className={styles.captureModal}
          onClose={() => setCapture(null)}
        >
          {capture.isVideo ? (
            <video className={styles.captureVideo} src={capture.url} controls autoPlay loop />
          ) : (
            <img className={styles.captureImage} src={capture.url} alt={t('renderCaptureTitle')} />
          )}
          <div className={styles.captureActions}>
            <Button variant="outlined" onClick={() => setCapture(null)}>
              {t('renderExit')}
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                const link = document.createElement('a')
                link.href = capture.url
                link.download = namedDownload(
                  previewName,
                  capture.filename.replace(/\.[^.]+$/, ''),
                  capture.filename.split('.').pop() ?? 'png'
                )
                link.click()
              }}
            >
              {t('renderSave')}
            </Button>
          </div>
        </Modal>
      ) : null}
    </div>
  )
})
