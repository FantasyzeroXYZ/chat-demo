import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useIsMobile } from '../../app/viewport.js'
import { useTranslate } from '../../i18n/index.js'
import { getContextRatio, getContextUsage } from '../../services/chat/contextUsage.js'
import { COMPACT_KEEP_ROUNDS } from '../../services/chat/compaction.js'
import { calcSessionCost } from '../../services/chat/usageCost.js'
import { cancelCompaction, compactContext, useChatStore } from '../../services/chat/store.js'
import type { Session } from '../../services/chat/types.js'
import { useAnchoredPosition, useDismiss } from '../base/anchored.js'
import { BottomSheet } from '../base/BottomSheet.js'
import { IconButton } from '../base/IconButton.js'
import { IconDataOutline16 } from '../base/icons.js'
import { showToast } from '../base/toastState.js'
import { CostPanel } from '../messages/CostPanel.js'
import styles from './ContextMeter.module.css'

/**
 * 当前聊天总消耗额度：图标按钮 + 浮层（桌面锚定、移动端底部抽屉）。
 * 金额按会话当前分支每条回复的实际模型与时段计价后累加，浮层底部保留上下文压缩入口。
 */
export const ContextMeter = ({ session }: { session: Session }) => {
  const t = useTranslate()
  const cost = calcSessionCost(session)
  const usage = getContextUsage(session)
  const ratio = getContextRatio(usage)
  const compacting = useChatStore((state) => state.compacting[session.id] === true)
  const isMobile = useIsMobile()
  const [open, setOpen] = useState(false)
  const { anchorRef, floatingRef, position } = useAnchoredPosition<HTMLSpanElement, HTMLDivElement>(
    open,
    { side: 'bottom', align: 'end', offset: 8 }
  )
  useDismiss(open, [anchorRef, floatingRef], () => setOpen(false))

  const runCompact = async () => {
    const result = await compactContext(session.id)
    if (result === 'ok') {
      showToast({ key: 'contextCompactOk' })
    } else if (result === 'nothing') {
      showToast({ key: 'contextCompactNothing' })
    } else {
      showToast({ key: 'contextCompactFailed', type: 'error' })
    }
  }
  const close = () => setOpen(false)
  const extra = (
    <div className={styles.footerActions}>
      <div className={styles.actions}>
        {session.compaction ? (
          <button
            type="button"
            className={styles.action}
            onClick={() => {
              cancelCompaction(session.id)
              showToast({ key: 'contextCompactCanceled' })
            }}
          >
            {t('contextCompactCancel')}
          </button>
        ) : (
          <button
            type="button"
            className={styles.action}
            disabled={compacting}
            onClick={() => void runCompact()}
          >
            {compacting ? t('contextCompactRunning') : t('contextCompactAction')}
          </button>
        )}
      </div>
      {session.compaction ? null : (
        <div className={styles.hint}>{t('contextCompactKeep', { rounds: COMPACT_KEEP_ROUNDS })}</div>
      )}
    </div>
  )
  const panel = (
    <CostPanel
      cost={cost}
      title={t('sessionUsageTitle')}
      pricing={t('sessionUsagePricing')}
      footer={
        ratio === null
          ? t('usageLengthUnknown')
          : t('usageLengthUsed', { percent: ratio.toFixed(0) })
      }
      extra={extra}
    />
  )

  return (
    <>
      <span ref={anchorRef} className={styles.anchor}>
        <IconButton
          size="xl"
          tone="primary"
          icon={<IconDataOutline16 />}
          tooltip={t('sessionUsageTitle')}
          tooltipPlacement="bottom"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        />
      </span>
      {isMobile ? (
        <BottomSheet open={open} onClose={close} label={t('sessionUsageTitle')}>
          {panel}
        </BottomSheet>
      ) : open ? (
        createPortal(
          <div
            ref={floatingRef}
            className={styles.panel}
            style={{ left: position?.left, top: position?.top }}
            role="dialog"
            aria-label={t('sessionUsageTitle')}
          >
            {panel}
          </div>,
          document.body
        )
      ) : null}
    </>
  )
}
