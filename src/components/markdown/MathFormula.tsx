import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { ensureKatex, type Katex } from '../../services/markdown/katex.js'
import { CopyButton } from '../messages/CopyButton.js'
import { MakeCardButton } from '../messages/MakeCardButton.js'
import { CollectButton } from '../messages/CollectButton.js'

/** renderToString 外层包裹的标签，组件自己渲染外层，这里切掉 */
const KATEX_WRAPPER = {
  inline: ['<span class="katex">', '</span>'],
  display: ['<span class="katex-display"><span class="katex">', '</span></span>'],
} as const

type MathHtmlResult = {
  html: string
  renderMode: 'katex' | 'fallback'
}

const noop = () => {}

/** KaTeX 渲染公式；出错时保留上次成功的结果（流式中公式未写完），没有则展示原文 */
const useMathHtml = (input: string, isInline: boolean): MathHtmlResult => {
  const previousResultRef = useRef<MathHtmlResult | null>(null)
  const katexRef = useRef(ensureKatex())
  const [katex, setKatex] = useState<Katex | null>(
    katexRef.current instanceof Promise ? null : katexRef.current
  )

  useEffect(() => {
    if (katexRef.current instanceof Promise) {
      katexRef.current.then(setKatex, noop)
    }
  }, [])

  return useMemo((): MathHtmlResult => {
    if (!katex) {
      return { html: input, renderMode: 'fallback' }
    }
    try {
      const [prefix, suffix] = KATEX_WRAPPER[isInline ? 'inline' : 'display']
      const html = katex
        .renderToString(input, { throwOnError: true, strict: false, displayMode: !isInline })
        .slice(prefix.length, -suffix.length)
      const result = { html, renderMode: 'katex' } as const
      previousResultRef.current = result
      return result
    } catch {
      return previousResultRef.current ?? { html: input, renderMode: 'fallback' }
    }
  }, [input, isInline, katex])
}

export const MathBlock = memo(function MathBlock({ value }: { value: string }) {
  const t = useTranslate()
  const [currentValue, setCurrentValue] = useState(value)
  const editedRef = useRef(false)
  useEffect(() => {
    if (!editedRef.current) {
      setCurrentValue(value)
    }
  }, [value])
  const { html, renderMode } = useMathHtml(currentValue, false)
  const [showSource, setShowSource] = useState(false)
  return (
    <div className="md-code-block">
      <div className="md-code-block-banner">
        <div className="md-code-block-switch" aria-label={t('mathSwitchLabel')}>
          <button
            type="button"
            aria-pressed={!showSource}
            onClick={() => setShowSource(false)}
          >
            {t('mathPreview')}
          </button>
          <button type="button" aria-pressed={showSource} onClick={() => setShowSource(true)}>
            {t('mathSource')}
          </button>
        </div>
        <div className="md-code-block-actions">
          <CollectButton content={currentValue} />
          <CopyButton text={currentValue} />
          <MakeCardButton front={currentValue} back={currentValue} />
        </div>
      </div>
      {showSource ? (
        <textarea
          className="md-code-editor"
          aria-label={t('codeEditorLabel')}
          spellCheck={false}
          value={currentValue}
          onChange={(event) => {
            editedRef.current = true
            setCurrentValue(event.target.value)
          }}
        />
      ) : renderMode === 'fallback' ? (
        <div className="math-preview">
          <span>{html}</span>
        </div>
      ) : (
        <div className="math-preview">
          <span className="katex" dangerouslySetInnerHTML={{ __html: html }}></span>
        </div>
      )}
    </div>
  )
})

export const InlineMath = memo(function InlineMath({ value }: { value: string }) {
  const { html, renderMode } = useMathHtml(value, true)
  if (renderMode === 'fallback') {
    return html
  }
  return <span className="katex" dangerouslySetInnerHTML={{ __html: html }}></span>
})
