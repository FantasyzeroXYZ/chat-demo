import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslate } from '../../i18n/index.js'
import type { ChatModel, MessageUsage } from '../../services/api/types.js'
import { getContextRatio, getContextUsage } from '../../services/chat/contextUsage.js'
import { useChatStore } from '../../services/chat/store.js'
import {
  calcUsageCost,
  formatCost,
  formatTokenCount,
  type CostItem,
} from '../../services/chat/usageCost.js'
import { useAnchoredPosition, useDismiss } from '../base/anchored.js'
import { IconButton } from '../base/IconButton.js'
import { IconDataOutline16 } from '../base/icons.js'
import styles from './UsageButton.module.css'

/**
 * 本轮消耗额度：图标按钮 + 浮层。金额按 deepseek-flash 高峰时段单价从本轮 usage 计算。
 * 底部占比取当前分支最近一轮的上下文用量，与顶部 ContextMeter 口径一致。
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

  const group = (title: string, item: CostItem) => (
    <div className={styles.group}>
      <div className={styles.groupTitle}>{title}</div>
      <div className={styles.row}>
        <span className={styles.label}>{t('usageUnitPrice')}</span>
        <span className={styles.value}>{t('usagePricePerMillion', { price: item.price })}</span>
      </div>
      <div className={styles.row}>
        <span className={styles.label}>{t('usageAmount')}</span>
        <span className={styles.value}>{t('usageTokens', { count: formatTokenCount(item.tokens) })}</span>
      </div>
      <div className={styles.row}>
        <span className={styles.label}>{t('usageSubtotal')}</span>
        <span className={styles.value}>{formatCost(item.amount)}</span>
      </div>
    </div>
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
      {open
        ? createPortal(
            <div
              ref={floatingRef}
              className={styles.panel}
              style={{ left: position?.left, top: position?.top }}
              role="dialog"
              aria-label={t('usageTitle')}
            >
              <div className={styles.head}>
                <div className={styles.headLeft}>
                  <IconDataOutline16 />
                  <span className={styles.title}>{t('usageTitle')}</span>
                  <span className={styles.badge}>{t('usageFree')}</span>
                </div>
                <span className={styles.total}>{formatCost(cost.total)}</span>
              </div>
              <div className={styles.sub}>
                {t(cost.peak ? 'usagePeakPricing' : 'usageOffPeakPricing')}
              </div>
              <div className={styles.notice}>
                {t(cost.peak ? 'usageOffPeakHint' : 'usagePeakHint')}
              </div>
              {group(t('usageCacheHit'), cost.cacheRead)}
              {group(t('usageCacheMiss'), cost.cacheMiss)}
              {group(t('usageOutput'), cost.output)}
              <div className={styles.footer}>
                <span className={styles.spinner} aria-hidden="true" />
                {ratio === null
                  ? t('usageLengthUnknown')
                  : t('usageLengthUsed', { percent: ratio.toFixed(0) })}
              </div>
            </div>,
            document.body
          )
        : null}
    </>
  )
}
