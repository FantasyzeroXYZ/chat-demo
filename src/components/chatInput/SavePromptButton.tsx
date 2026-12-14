import { useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { addPrompt } from '../../services/prompts.js'
import { IconBookmarkOutline16 } from '../base/icons.js'
import { Button } from '../base/Button.js'
import { IconButton } from '../base/IconButton.js'
import { Modal } from '../base/Modal.js'
import styles from './ChatInput.module.css'

/** 把气泡内容保存为提示词：弹窗预填内容，可改标题后保存或取消 */
export const SavePromptButton = ({ content }: { content: string }) => {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')

  const save = () => {
    const trimmedTitle = title.trim()
    addPrompt(trimmedTitle || content.trim().slice(0, 20), content.trim())
    setOpen(false)
    setTitle('')
  }

  return (
    <>
      <IconButton
        icon={<IconBookmarkOutline16 />}
        tooltip={t('promptSaveAs')}
        tooltipPlacement="bottom"
        onClick={() => setOpen(true)}
      />
      {open ? (
        <Modal
          title={t('promptSaveAs')}
          className={styles.promptModal}
          onClose={() => setOpen(false)}
          footer={
            <div className={styles.promptActions}>
              <Button variant="outlined" autoFocus onClick={() => setOpen(false)}>
                {t('cancel')}
              </Button>
              <Button variant="primary" onClick={save}>
                {t('promptSave')}
              </Button>
            </div>
          }
        >
          <div className={styles.promptForm}>
            <input
              className={styles.promptInput}
              aria-label={t('promptName')}
              placeholder={t('promptName')}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
            <textarea
              className={styles.promptTextarea}
              aria-label={t('promptContent')}
              rows={6}
              value={content}
              readOnly
            />
          </div>
        </Modal>
      ) : null}
    </>
  )
}
