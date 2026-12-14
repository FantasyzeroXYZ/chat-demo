import clsx from 'clsx'
import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslate } from '../../i18n/index.js'
import {
  addPrompt,
  fillPrompt,
  getPromptFields,
  removePrompt,
  usePrompts,
  type Prompt,
  type PromptKind,
} from '../../services/prompts.js'
import { useAnchoredPosition, useDismiss } from '../base/anchored.js'
import {
  IconAddOutline16,
  IconBookmarkOutline16,
  IconCloseFill14,
  IconSearchOutline16,
  IconTrashOutline16,
} from '../base/icons.js'
import { Button } from '../base/Button.js'
import { IconButton } from '../base/IconButton.js'
import { Toggle } from '../base/Toggle.js'
import styles from './PromptButton.module.css'

type Mode = 'list' | 'add' | 'fill'

/** 提示词按钮：浮层列出本地提示词，右上角新增；模板提示词使用前逐项填空 */
export const PromptButton = ({ onInsert }: { onInsert: (content: string) => void }) => {
  const t = useTranslate()
  const prompts = usePrompts((state) => state.prompts)
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<Mode>('list')
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<PromptKind>('text')
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [filling, setFilling] = useState<Prompt | null>(null)
  const [values, setValues] = useState<Record<string, string>>({})
  const contentRef = useRef<HTMLTextAreaElement>(null)

  const reset = () => {
    setMode('list')
    setFilling(null)
    setValues({})
  }
  const close = () => {
    setOpen(false)
    reset()
    setQuery('')
    setKind('text')
    setTitle('')
    setContent('')
  }

  const keyword = query.trim().toLocaleLowerCase()
  const visiblePrompts = keyword
    ? prompts.filter((prompt) => prompt.title.toLocaleLowerCase().includes(keyword))
    : prompts
  const templateFields = getPromptFields(content)
  const fillFields = filling ? getPromptFields(filling.content) : []
  const canSave = !!content.trim() && (kind === 'text' || templateFields.length > 0)
  const canFill =
    fillFields.length > 0 && fillFields.every((field) => (values[field] ?? '').trim().length > 0)

  // 输入栏在页面底部，浮层优先向上展开；高度按视口收缩，内容多时自身滚动
  const { anchorRef, floatingRef, position } = useAnchoredPosition<HTMLSpanElement, HTMLDivElement>(
    open,
    {
      side: 'top',
      align: 'end',
      offset: 8,
      maxHeight: 360,
      measureKey:
        mode === 'fill'
          ? `fill:${filling?.id}`
          : mode === 'add'
            ? `add:${kind}`
            : `list:${keyword}`,
    }
  )
  useDismiss(open, [anchorRef, floatingRef], close)

  const save = () => {
    const trimmedTitle = title.trim()
    const trimmedContent = content.trim()
    if (!trimmedContent || (kind === 'template' && templateFields.length === 0)) {
      return
    }
    addPrompt(trimmedTitle || trimmedContent.slice(0, 20), trimmedContent, kind)
    setTitle('')
    setContent('')
    reset()
  }

  /** 把 textarea 中选中的文本包成 {{ }}；无选区时在光标处插入空占位符 */
  const wrapSelection = () => {
    const textarea = contentRef.current
    if (!textarea) {
      return
    }
    const start = textarea.selectionStart
    const end = textarea.selectionEnd
    const selected = content.slice(start, end)
    setContent(`${content.slice(0, start)}{{${selected}}}${content.slice(end)}`)
    requestAnimationFrame(() => {
      textarea.focus()
      textarea.setSelectionRange(start + 2, start + 2 + selected.length)
    })
  }

  const insert = (prompt: Prompt) => {
    if (prompt.kind === 'template') {
      const fields = getPromptFields(prompt.content)
      if (fields.length > 0) {
        setFilling(prompt)
        setValues(Object.fromEntries(fields.map((field) => [field, ''])))
        setMode('fill')
        return
      }
    }
    onInsert(prompt.content)
    close()
  }

  return (
    <>
      <span ref={anchorRef} className={styles.anchor}>
        <IconButton
          size="m"
          icon={<IconBookmarkOutline16 />}
          tooltip={t('promptTitle')}
          aria-expanded={open}
          onClick={() => (open ? close() : setOpen(true))}
        />
      </span>
      {open
        ? createPortal(
            <div
              ref={floatingRef}
              className={styles.panel}
              style={
                position
                  ? { top: position.top, right: position.right, maxHeight: position.maxHeight }
                  : { visibility: 'hidden' }
              }
              role="dialog"
              aria-label={t('promptTitle')}
            >
              <div className={styles.header}>
                <span className={styles.title}>
                  {mode === 'fill' ? t('promptFillTitle') : t('promptTitle')}
                </span>
                <IconButton
                  size="xs"
                  icon={mode === 'list' ? <IconAddOutline16 /> : <IconCloseFill14 />}
                  tooltip={mode === 'list' ? t('promptAdd') : t('cancel')}
                  onClick={() => (mode === 'list' ? setMode('add') : reset())}
                />
              </div>
              {mode === 'add' ? (
                <div className={styles.form}>
                  <div className={styles.kindRow}>
                    <span>{t('promptKind')}</span>
                    <div className={styles.kindValue}>
                      <span>
                        {kind === 'template' ? t('promptKindTemplate') : t('promptKindText')}
                      </span>
                      <Toggle
                        checked={kind === 'template'}
                        onChange={(checked) => setKind(checked ? 'template' : 'text')}
                        ariaLabel={t('promptKindTemplate')}
                      />
                    </div>
                  </div>
                  {kind === 'template' ? (
                    <div className={styles.hint}>
                      {t('promptPlaceholderHint')}
                      {templateFields.length === 0 && content.trim()
                        ? ` · ${t('promptNeedPlaceholder')}`
                        : ''}
                    </div>
                  ) : null}
                  <input
                    className={styles.input}
                    aria-label={t('promptName')}
                    placeholder={t('promptName')}
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                  />
                  {kind === 'template' ? (
                    <div className={styles.contentToolbar}>
                      <span className={styles.fieldLabel}>{t('promptContent')}</span>
                      <Button
                        variant="outlined"
                        size="s"
                        aria-label={t('promptWrapSelection')}
                        title={t('promptWrapSelection')}
                        onClick={wrapSelection}
                      >
                        {'{{ }}'}
                      </Button>
                    </div>
                  ) : null}
                  <textarea
                    ref={contentRef}
                    className={styles.textarea}
                    aria-label={t('promptContent')}
                    placeholder={t('promptContent')}
                    rows={3}
                    value={content}
                    onChange={(event) => setContent(event.target.value)}
                  />
                  <div className={styles.actions}>
                    <Button variant="outlined" size="s" onClick={reset}>
                      {t('cancel')}
                    </Button>
                    <Button variant="primary" size="s" disabled={!canSave} onClick={save}>
                      {t('promptSave')}
                    </Button>
                  </div>
                </div>
              ) : mode === 'fill' && filling ? (
                <div className={styles.form}>
                  {fillFields.map((field, index) => (
                    <label key={field} className={styles.field}>
                      <span className={styles.fieldLabel}>{field}</span>
                      <input
                        className={styles.input}
                        autoFocus={index === 0}
                        value={values[field] ?? ''}
                        onChange={(event) =>
                          setValues((previous) => ({ ...previous, [field]: event.target.value }))
                        }
                      />
                    </label>
                  ))}
                  <div className={styles.actions}>
                    <Button variant="outlined" size="s" onClick={reset}>
                      {t('cancel')}
                    </Button>
                    <Button
                      variant="primary"
                      size="s"
                      disabled={!canFill}
                      onClick={() => {
                        onInsert(fillPrompt(filling.content, values))
                        close()
                      }}
                    >
                      {t('promptFill')}
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  <div className={styles.search}>
                    <span className={styles.searchIcon}>
                      <IconSearchOutline16 />
                    </span>
                    <input
                      className={styles.searchInput}
                      aria-label={t('promptSearch')}
                      placeholder={t('promptSearch')}
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                    />
                  </div>
                  <div className={styles.list}>
                    {prompts.length === 0 ? (
                      <div className={styles.empty}>{t('promptEmpty')}</div>
                    ) : visiblePrompts.length === 0 ? (
                      <div className={styles.empty}>{t('promptNoMatch')}</div>
                    ) : null}
                    {visiblePrompts.map((prompt) => (
                      <div key={prompt.id} className={styles.item}>
                        <div className={styles.text}>
                          <div className={styles.nameRow}>
                            <div className={styles.name}>{prompt.title}</div>
                            <span
                              className={clsx(
                                styles.badge,
                                prompt.kind === 'template' && styles.templateBadge
                              )}
                            >
                              {prompt.kind === 'template'
                                ? t('promptKindTemplate')
                                : t('promptKindText')}
                            </span>
                          </div>
                          <div className={styles.preview}>{prompt.content}</div>
                        </div>
                        <Button variant="outlined" size="s" onClick={() => insert(prompt)}>
                          {t('promptUse')}
                        </Button>
                        <IconButton
                          size="xs"
                          icon={<IconTrashOutline16 />}
                          tooltip={t('delete')}
                          onClick={() => removePrompt(prompt.id)}
                        />
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>,
            document.body
          )
        : null}
    </>
  )
}
