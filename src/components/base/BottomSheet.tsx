import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import styles from './BottomSheet.module.css'

/**
 * 移动端底部抽屉：半透明遮罩 + 底部圆角面板 + 顶部 drag handle。
 * 点遮罩或按 Esc 关闭；内容区可滚动，背景滚动由 App 的 usePreventPageScroll 统一处理。
 */
export const BottomSheet = ({
  open,
  onClose,
  label,
  children,
}: {
  open: boolean
  onClose: () => void
  label: string
  children: ReactNode
}) => {
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  useEffect(() => {
    if (!open) {
      return
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseRef.current()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open])

  if (!open) {
    return null
  }
  return createPortal(
    <div
      className={styles.overlay}
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <div className={styles.sheet} role="dialog" aria-modal="true" aria-label={label}>
        <div className={styles.handle} aria-hidden="true" />
        <div className={styles.content}>{children}</div>
      </div>
    </div>,
    document.body
  )
}
