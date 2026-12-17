import clsx from 'clsx'
import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslate, type TranslationKey } from '../../i18n/index.js'
import {
  addStyle,
  removeStyle,
  setSessionStyle,
  updateStyle,
  useStyles,
  useStyleSelection,
  type StylePreset,
} from '../../services/styles.js'
import { useAnchoredPosition, useDismiss } from '../base/anchored.js'
import {
  IconAddOutline16,
  IconCheckedOutline14,
  IconCloseFill14,
  IconEditOutline16,
  IconTrashOutline16,
} from '../base/icons.js'
import { Button } from '../base/Button.js'
import { IconButton } from '../base/IconButton.js'
import styles from './StyleButton.module.css'

type Mode = { type: 'list' } | { type: 'add' } | { type: 'edit'; preset: StylePreset }

/** 会话风格按钮：浮层列出风格预设，点击选用（会话级生效）；支持新增/编辑/删除 */
export const StyleButton = ({ sessionId }: { sessionId: string }) => {
  const t = useTranslate()
  const stylesList = useStyles((state) => state.styles)
  const selection = useStyleSelection((state) => state.selection)
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<Mode>({ type: 'list' })
  const [name, setName] = useState('')
  const [content, setContent] = useState('')
  const contentRef = useRef<HTMLTextAreaElement>(null)

  const selectedId = selection[sessionId]
  const activeStyle = selectedId
    ? stylesList.find((item) => item.id === selectedId)
    : null
  const close = () => {
    setOpen(false)
    setMode({ type: 'list' })
    setName('')
    setContent('')
  }

  // 顶栏在页面顶部，浮层向下展开
  const { anchorRef, floatingRef, position } = useAnchoredPosition<HTMLSpanElement, HTMLDivElement>(
    open,
    {
      side: 'bottom',
      align: 'end',
      offset: 8,
      maxHeight: 360,
      measureKey: mode.type === 'list' ? 'list' : mode.type === 'add' ? 'add' : `edit:${mode.preset.id}`,
    }
  )
  useDismiss(open, [anchorRef, floatingRef], close)

  const startEdit = (preset: StylePreset) => {
    setMode({ type: 'edit', preset })
    setName(preset.name)
    setContent(preset.content)
  }
  const reset = () => {
    setMode({ type: 'list' })
    setName('')
    setContent('')
    contentRef.current?.blur()
  }
  const save = () => {
    const trimmedName = name.trim()
    const trimmedContent = content.trim()
    if (!trimmedContent) {
      return
    }
    if (mode.type === 'add') {
      addStyle(trimmedName || trimmedContent.slice(0, 12), trimmedContent)
    } else if (mode.type === 'edit') {
      updateStyle(mode.preset.id, {
        name: trimmedName || trimmedContent.slice(0, 12),
        content: trimmedContent,
      })
    }
    reset()
  }
  const canSave = !!content.trim()

  const slotLabel = (slot: TranslationKey) => t(slot)

  return (
    <>
      {/* 会话顶部的风格切换：图标按钮，与其它顶栏图标同规格；浮层里显示当前风格 */}
      <span ref={anchorRef} className={styles.anchor}>
        <IconButton
          size="xl"
          tone="primary"
          icon={<IconEditOutline16 />}
          tooltip={activeStyle ? activeStyle.name : t('styleTitle')}
          tooltipPlacement="bottom"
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
              aria-label={t('styleTitle')}
            >
              <div className={styles.header}>
                <span className={styles.title}>
                  {mode.type === 'list' ? t('styleTitle') : mode.type === 'add' ? t('styleAdd') : t('styleEdit')}
                </span>
                {mode.type === 'list' ? (
                  <IconButton
                    size="xs"
                    icon={<IconAddOutline16 />}
                    tooltip={t('styleAdd')}
                    onClick={() => setMode({ type: 'add' })}
                  />
                ) : (
                  <IconButton
                    size="xs"
                    icon={<IconCloseFill14 />}
                    tooltip={t('cancel')}
                    onClick={reset}
                  />
                )}
              </div>
              {mode.type === 'add' || mode.type === 'edit' ? (
                <div className={styles.form}>
                  <input
                    className={styles.input}
                    aria-label={t('styleName')}
                    placeholder={t('styleName')}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                  />
                  <textarea
                    ref={contentRef}
                    className={styles.textarea}
                    aria-label={t('styleContent')}
                    placeholder={t('styleContent')}
                    rows={3}
                    spellCheck={false}
                    value={content}
                    onChange={(event) => setContent(event.target.value)}
                  />
                  <div className={styles.actions}>
                    <Button variant="outlined" size="s" onClick={reset}>
                      {t('cancel')}
                    </Button>
                    <Button variant="primary" size="s" disabled={!canSave} onClick={save}>
                      {t('styleSave')}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className={styles.list}>
                  <div
                    className={clsx(styles.item, !selectedId && styles.noneItem)}
                    onClick={() => {
                      setSessionStyle(sessionId, null)
                      close()
                    }}
                  >
                    <div className={styles.itemText}>
                      <div className={styles.itemName}>{slotLabel('styleNone')}</div>
                    </div>
                    {!selectedId ? (
                      <span className={styles.checked}>
                        <IconCheckedOutline14 />
                      </span>
                    ) : null}
                  </div>
                  <div className={styles.divider} />
                  {stylesList.length === 0 ? <div className={styles.empty}>{t('styleEmpty')}</div> : null}
                  {stylesList.map((preset) => (
                    <div key={preset.id} className={styles.item}>
                      <div
                        className={styles.itemText}
                        onClick={() => {
                          setSessionStyle(sessionId, preset.id)
                          close()
                        }}
                      >
                        <div className={styles.itemName}>{preset.name}</div>
                        <div className={styles.itemPreview}>{preset.content}</div>
                      </div>
                      {selectedId === preset.id ? (
                        <span className={styles.checked}>
                          <IconCheckedOutline14 />
                        </span>
                      ) : null}
                      <IconButton
                        size="xs"
                        icon={<IconEditOutline16 />}
                        tooltip={t('styleEdit')}
                        onClick={() => startEdit(preset)}
                      />
                      <IconButton
                        size="xs"
                        icon={<IconTrashOutline16 />}
                        tooltip={t('delete')}
                        onClick={() => removeStyle(preset.id)}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>,
            document.body
          )
        : null}
    </>
  )
}
