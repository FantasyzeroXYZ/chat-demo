import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useIsMobile } from '../../app/viewport.js'
import { useTranslate } from '../../i18n/index.js'
import type { ChatModel, MessageUsage } from '../../services/api/types.js'
import { getContextRatio, getContextUsage } from '../../services/chat/contextUsage.js'
import { calcUsageCost } from '../../services/chat/usageCost.js'
import { useChatStore } from '../../services/chat/store.js'
import { useAnchoredPosition, useDismiss } from '../base/anchored.js'
import { BottomSheet } from '../base/BottomSheet.js'
import { IconButton } from '../base/IconButton.js'
import { IconDataOutline16 } from '../base/icons.js'
import { CostPanel } from './CostPanel.js'
import styles from './UsageButton.module.css'

/**
 * 本轮消耗额度：图标按钮 + 浮层。金额按本轮模型与高峰/空闲时段单价从 usage 计算。
 * 桌面为锚定浮层，移动端为底部抽屉；两者共用 CostPanel 展示明细。
 */
export const UsageButton = ({
  usage,
  model,
  createdAt,
  sessionId,
}: {
  usage: MessageUsage | undefined
  model: ChatModel | null
  createdAt: number
  sessionId: string
}) => {
  const t = useTranslate()
  const cost = calcUsageCost(usage, model, createdAt)
  const isMobile = useIsMobile()
  const [open, setOpen] = useState(false)
  const { anchorRef, floatingRef, position } = useAnchoredPosition<HTMLSpanElement, HTMLDivElement>(
    open,
    { side: 'top', align: 'end', offset: 8 }
  )
  useDismiss(open, [anchorRef, floatingRef], () => setOpen(false))
  const session = useChatStore((state) => state.sessionCache[sessionId])
  const ratio = session ? getContextRatio(getContextUsage(session)) : null

  if (!cost) {
    return null
  }
  const close = () => setOpen(false)
  const panel = (
    <CostPanel
      cost={cost}
      title={t('usageTitle')}
      pricing={t(cost.peak ? 'usagePeakPricing' : 'usageOffPeakPricing')}
      notice={t(cost.peak ? 'usageOffPeakHint' : 'usagePeakHint')}
      footer={
        ratio === null
          ? t('usageLengthUnknown')
          : t('usageLengthUsed', { percent: ratio.toFixed(0) })
      }
    />
  )

  return (
    <>
      <span ref={anchorRef}>
        <IconButton
          icon={<IconDataOutline16 />}
          tooltip={t('usageTitle')}
          tooltipPlacement="top"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        />
      </span>
      {isMobile ? (
        <BottomSheet open={open} onClose={close} label={t('usageTitle')}>
          {panel}
        </BottomSheet>
      ) : open ? (
        createPortal(
          <div
            ref={floatingRef}
            className={styles.panel}
            style={{ left: position?.left, top: position?.top }}
            role="dialog"
            aria-label={t('usageTitle')}
          >
            {panel}
          </div>,
          document.body
        )
      ) : null}
    </>
  )
}
