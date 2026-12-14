import { useEffect, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { Button } from '../base/Button.js'
import { Modal } from '../base/Modal.js'
import styles from './CardEditor.module.css'

/** 制卡预览悬浮框：字段（HTML）与标签已预填，用户可继续编辑后确认入库 */
export const CardEditor = ({
  deckName,
  modelName,
  initialFields,
  initialTags,
  busy,
  onConfirm,
  onClose,
}: {
  deckName: string
  modelName: string
  /** 字段名 → 字段值（HTML） */
  initialFields: Record<string, string>
  initialTags: string
  busy: boolean
  onConfirm: (fields: Record<string, string>, tags: string) => void
  onClose: () => void
}) => {
  const t = useTranslate()
  const [fields, setFields] = useState(initialFields)
  const [tags, setTags] = useState(initialTags)
  // 每次 open 传入新的 initialFields 时重置草稿
  useEffect(() => {
    setFields(initialFields)
    setTags(initialTags)
  }, [initialFields, initialTags])

  return (
    <Modal title={t('cardEditorTitle')} closable onClose={onClose}>
      <div className={styles.field}>
        <div className={styles.fieldLabel}>
          {t('cardEditorTarget', { deck: deckName, model: modelName })}
        </div>
      </div>
      {Object.entries(fields).map(([name, value]) => (
        <div key={name} className={styles.field}>
          <div className={styles.fieldLabel}>{name}</div>
          <textarea
            className={styles.fieldInput}
            aria-label={name}
            rows={name === 'Tags' ? undefined : 3}
            spellCheck={false}
            value={value}
            onChange={(event) => setFields((prev) => ({ ...prev, [name]: event.target.value }))}
          />
        </div>
      ))}
      <div className={styles.field}>
        <div className={styles.fieldLabel}>{t('cardEditorTags')}</div>
        <input
          className={`${styles.fieldInput} ${styles.tagsInput}`}
          aria-label={t('cardEditorTags')}
          value={tags}
          onChange={(event) => setTags(event.target.value)}
        />
      </div>
      <div className={styles.footer}>
        <Button variant="outlined" size="m" disabled={busy} onClick={onClose}>
          {t('cardEditorCancel')}
        </Button>
        <Button
          variant="primary"
          size="m"
          disabled={busy}
          onClick={() => onConfirm(fields, tags)}
        >
          {t('cardEditorConfirm')}
        </Button>
      </div>
    </Modal>
  )
}
