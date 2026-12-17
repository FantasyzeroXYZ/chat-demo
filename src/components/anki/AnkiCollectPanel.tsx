import { useEffect, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { ankiAddNote, ankiModelFieldNames, toFieldHtml } from '../../services/anki.js'
import { useAnkiCollect } from '../../services/ankiCollect.js'
import { lanErrorDetail } from '../../services/lan.js'
import { useSettings } from '../../services/settings.js'
import { copyText } from '../../utils/clipboard.js'
import { Button } from '../base/Button.js'
import { IconButton } from '../base/IconButton.js'
import { IconCheckOutline16, IconCopyOutline16, IconTrashOutline16 } from '../base/icons.js'
import { showToast } from '../base/toastState.js'
import styles from './AnkiCollectPanel.module.css'

/**
 * Anki 收集栏：从右侧展开的面板。字段来自 AnkiConnect 当前模型；
 * 内容在草稿区手动编辑/截取/复制到其它字段，确认后以纯文本转 HTML 手动制卡。
 */
export const AnkiCollectPanel = () => {
  const t = useTranslate()
  const { open, fields, tags, closePanel, setField, setTags, clearFields } = useAnkiCollect()
  const [modelFields, setModelFields] = useState<string[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [copiedField, setCopiedField] = useState<string | null>(null)

  useEffect(() => {
    if (!open) {
      return
    }
    const { lan } = useSettings.getState()
    const target = { host: lan.ankiHost, port: lan.ankiPort }
    void ankiModelFieldNames(target, lan.ankiModel)
      .then((result) =>
        setModelFields(
          Array.isArray(result) && result.length > 0
            ? result
            : [lan.ankiFrontField, lan.ankiBackField]
        )
      )
      .catch(() => {
        const lan = useSettings.getState().lan
        setModelFields([lan.ankiFrontField, lan.ankiBackField])
      })
  }, [open])

  if (!open) {
    return null
  }

  const copyField = async (name: string) => {
    if (!(await copyText(fields[name] ?? ''))) {
      showToast({ key: 'copyFailed' })
      return
    }
    setCopiedField(name)
    setTimeout(() => setCopiedField(null), 1500)
  }

  const submit = async () => {
    setSubmitting(true)
    try {
      const { lan } = useSettings.getState()
      const target = { host: lan.ankiHost, port: lan.ankiPort }
      const noteFields: Record<string, string> = {}
      for (const name of modelFields) {
        const value = fields[name]?.trim()
        if (value) {
          noteFields[name] = toFieldHtml(value)
        }
      }
      if (Object.keys(noteFields).length === 0) {
        showToast({ key: 'collectEmpty', type: 'error' })
        setSubmitting(false)
        return
      }
      await ankiAddNote(target, {
        deckName: lan.ankiDeck,
        modelName: lan.ankiModel,
        fields: noteFields,
        tags: tags
          .split(/[,，、\s]+/)
          .map((tag) => tag.trim())
          .filter(Boolean),
      })
      clearFields()
      closePanel()
      showToast({ key: 'makeCardSuccess' })
    } catch (error) {
      showToast({
        key: 'makeCardFailed',
        type: 'error',
        params: { message: lanErrorDetail(error) },
      })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <div className={styles.mask} onClick={closePanel} />
      <div className={styles.panel} role="dialog" aria-modal="true" aria-label={t('collectTitle')}>
        <div className={styles.head}>
          <span className={styles.title}>{t('collectTitle')}</span>
          <Button variant="outlined" size="s" onClick={closePanel}>
            {t('collectClose')}
          </Button>
        </div>
        <div className={styles.description}>{t('collectDescription')}</div>
        <div className={styles.fields}>
          {modelFields.map((name) => (
            <div key={name} className={styles.field}>
              <div className={styles.fieldHead}>
                <span className={styles.fieldLabel}>{name}</span>
                <IconButton
                  icon={copiedField === name ? <IconCheckOutline16 /> : <IconCopyOutline16 />}
                  tooltip={t('copy')}
                  tooltipPlacement="bottom"
                  onClick={() => void copyField(name)}
                />
              </div>
              <textarea
                className={styles.fieldInput}
                aria-label={name}
                rows={4}
                spellCheck={false}
                placeholder={t('collectFieldPlaceholder')}
                value={fields[name] ?? ''}
                onChange={(event) => setField(name, event.target.value)}
              />
            </div>
          ))}
        </div>
        <div className={styles.field}>
          <div className={styles.fieldLabel}>{t('cardEditorTags')}</div>
          <input
            className={styles.tagsInput}
            aria-label={t('cardEditorTags')}
            value={tags}
            onChange={(event) => setTags(event.target.value)}
          />
        </div>
        <div className={styles.footer}>
          <IconButton
            icon={<IconTrashOutline16 />}
            tooltip={t('collectClear')}
            tooltipPlacement="bottom"
            onClick={clearFields}
          />
          <Button variant="primary" size="m" disabled={submitting} onClick={() => void submit()}>
            {t('collectSubmit')}
          </Button>
        </div>
      </div>
    </>
  )
}
