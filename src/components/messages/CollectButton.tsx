import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslate } from '../../i18n/index.js'
import { ankiModelFieldNames } from '../../services/anki.js'
import { useAnkiCollect } from '../../services/ankiCollect.js'
import { useSettings } from '../../services/settings.js'
import { useAnchoredPosition, useDismiss } from '../base/anchored.js'
import { IconButton } from '../base/IconButton.js'
import { IconAddOutline16 } from '../base/icons.js'
import { showToast } from '../base/toastState.js'
import styles from './CollectButton.module.css'

/**
 * 「导入到收集栏」按钮：点击弹出字段名菜单（来自 AnkiConnect 当前模型），
 * 选中字段后把内容追加进 Anki 收集栏草稿，并打开面板。
 * 所有预览标题栏与助手消息底部共用。
 */
export const CollectButton = ({ content }: { content: string }) => {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const [fields, setFields] = useState<string[] | null>(null)
  const [loading, setLoading] = useState(false)
  const { anchorRef, floatingRef, position } = useAnchoredPosition<HTMLSpanElement, HTMLDivElement>(
    open,
    { side: 'bottom', align: 'end', offset: 8, maxHeight: 320 }
  )
  useDismiss(open, [anchorRef, floatingRef], () => setOpen(false))

  const toggle = () => {
    if (open) {
      setOpen(false)
      return
    }
    setOpen(true)
    setLoading(true)
    const { lan } = useSettings.getState()
    const target = { host: lan.ankiHost, port: lan.ankiPort }
    void ankiModelFieldNames(target, lan.ankiModel)
      .then((result) => {
        setFields(
          Array.isArray(result) && result.length > 0
            ? result
            : [lan.ankiFrontField, lan.ankiBackField]
        )
      })
      .catch(() => {
        setFields([useSettings.getState().lan.ankiFrontField, useSettings.getState().lan.ankiBackField])
        showToast({ key: 'collectFieldsFallback', type: 'error' })
      })
      .finally(() => setLoading(false))
  }

  const choose = (name: string) => {
    useAnkiCollect.getState().addToField(name, content)
    useAnkiCollect.getState().openPanel()
    setOpen(false)
    showToast({ key: 'collectAdded', params: { field: name } })
  }

  return (
    <>
      <span ref={anchorRef}>
        <IconButton
          icon={<IconAddOutline16 />}
          tooltip={t('collectToAnki')}
          tooltipPlacement="bottom"
          aria-expanded={open}
          onClick={toggle}
        />
      </span>
      {open
        ? createPortal(
            <div
              ref={floatingRef}
              className={styles.menu}
              style={{ left: position?.left, top: position?.top, maxHeight: position?.maxHeight }}
              role="dialog"
              aria-label={t('collectSelectField')}
            >
              <div className={styles.title}>{t('collectSelectField')}</div>
              {loading || fields === null ? (
                <div className={styles.status}>{t('collectLoadingFields')}</div>
              ) : (
                fields.map((name) => (
                  <button
                    key={name}
                    type="button"
                    className={styles.item}
                    onClick={() => choose(name)}
                  >
                    {name}
                  </button>
                ))
              )}
            </div>,
            document.body
          )
        : null}
    </>
  )
}
