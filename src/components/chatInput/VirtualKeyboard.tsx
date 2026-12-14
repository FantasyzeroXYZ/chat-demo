import clsx from 'clsx'
import { useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { useTranslate } from '../../i18n/index.js'
import { useAnchoredPosition, useDismiss } from '../base/anchored.js'
import { IconKeyboardOutline16 } from '../base/icons.js'
import { IconButton } from '../base/IconButton.js'
import styles from './VirtualKeyboard.module.css'

/** 字母行：shift 切换大小写 */
const LETTER_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm']
const DIGIT_ROW = '1234567890'
/** 常用中文标点行 */
const PUNCT_ROW = ['，', '。', '？', '！', '、', '：', '；', '…', '—', '·']

/** 虚拟输入键盘：把按键内容插入输入框，供触屏设备或无实体键盘场景使用 */
export const VirtualKeyboard = ({
  onInsert,
  onBackspace,
  /** 外部锚元素：提供时浮层锚到它（如输入容器顶部），避免盖住输入栏 */
  anchorRef,
}: {
  onInsert: (content: string) => void
  onBackspace: () => void
  anchorRef?: RefObject<HTMLSpanElement | null>
}) => {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const [shift, setShift] = useState(false)

  const { anchorRef: anchorRefFromHook, floatingRef, position } = useAnchoredPosition<
    HTMLSpanElement,
    HTMLDivElement
  >(open, { side: 'top', align: 'end', offset: 8, anchorRef })
  const refs = anchorRef ? [anchorRef, floatingRef] : [anchorRefFromHook, floatingRef]
  useDismiss(open, refs, () => setOpen(false))

  const press = (char: string) => {
    onInsert(char)
    // 字母键点击后复位 shift，与实体键盘单击行为一致
    if (shift && LETTER_ROWS.some((row) => row.includes(char.toLowerCase()))) {
      setShift(false)
    }
  }

  const letterKey = (char: string) => (shift ? char.toUpperCase() : char)

  return (
    <>
      {/* 外部锚点模式下不渲染本地锚 span，浮层锚到调用方提供的元素上 */}
      {anchorRef ? null : (
        <span ref={anchorRefFromHook} className={styles.anchor}>
          <IconButton
            size="m"
            icon={<IconKeyboardOutline16 />}
            tooltip={t('keyboardTitle')}
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          />
        </span>
      )}
      {anchorRef ? (
        <IconButton
          size="m"
          icon={<IconKeyboardOutline16 />}
          tooltip={t('keyboardTitle')}
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        />
      ) : null}
      {open
        ? createPortal(
            <div
              ref={floatingRef}
              className={styles.panel}
              style={{ left: position?.left, top: position?.top }}
              role="dialog"
              aria-label={t('keyboardTitle')}
            >
              <div className={styles.row}>
                {[...DIGIT_ROW].map((char) => (
                  <button key={char} type="button" className={styles.key} onClick={() => press(char)}>
                    {char}
                  </button>
                ))}
              </div>
              {LETTER_ROWS.map((row) => (
                <div key={row} className={styles.row}>
                  {[...row].map((char) => (
                    <button
                      key={char}
                      type="button"
                      className={clsx(styles.key, styles.letterKey)}
                      onClick={() => press(letterKey(char))}
                    >
                      {letterKey(char)}
                    </button>
                  ))}
                </div>
              ))}
              <div className={styles.row}>
                <button
                  type="button"
                  className={clsx(styles.key, styles.shiftKey, shift && styles.shiftActive)}
                  aria-label={t('keyboardShift')}
                  onClick={() => setShift((value) => !value)}
                >
                  ⇧
                </button>
                {[...PUNCT_ROW].map((char) => (
                  <button key={char} type="button" className={styles.key} onClick={() => press(char)}>
                    {char}
                  </button>
                ))}
              </div>
              <div className={styles.row}>
                <button
                  type="button"
                  className={clsx(styles.key, styles.wideKey)}
                  onClick={() => onInsert(' ')}
                >
                  {t('keyboardSpace')}
                </button>
                <button
                  type="button"
                  className={clsx(styles.key, styles.wideKey)}
                  onClick={onBackspace}
                >
                  ⌫ {t('keyboardBackspace')}
                </button>
                <button
                  type="button"
                  className={clsx(styles.key, styles.wideKey)}
                  onClick={() => onInsert('\n')}
                >
                  ⏎ {t('keyboardNewline')}
                </button>
              </div>
            </div>,
            document.body
          )
        : null}
    </>
  )
}
