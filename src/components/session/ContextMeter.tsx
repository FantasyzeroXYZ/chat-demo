import clsx from 'clsx'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslate } from '../../i18n/index.js'
import { getContextRatio, getContextUsage } from '../../services/chat/contextUsage.js'
import { COMPACT_KEEP_ROUNDS } from '../../services/chat/compaction.js'
import {
  calcSessionCost,
  formatCost,
  formatTokenCount,
  type CostItem,
} from '../../services/chat/usageCost.js'
import { cancelCompaction, compactContext, useChatStore } from '../../services/chat/store.js'
import type { Session } from '../../services/chat/types.js'
import { useAnchoredPosition, useDismiss } from '../base/anchored.js'
import { IconButton } from '../base/IconButton.js'
import { IconDataOutline16 } from '../base/icons.js'
import { showToast } from '../base/toastState.js'
import styles from './ContextMeter.module.css'

/** 超过该比例后对话长度转为警示色，提示考虑压缩 */
const WARN_RATIO = 80

/**
 * 当前聊天总消耗额度：图标按钮 + 浮层。金额按会话当前分支每条回复的实际模型与
 * 高峰/空闲时段计价后累加，口径与消息操作栏的「本轮消耗额度」一致。
 * 浮层底部保留原有的上下文占用与压缩入口。
 */
export const ContextMeter = ({ session }: { session: Session }) => {
  const t = useTranslate()
  const cost = calcSessionCost(session)
  const usage = getContextUsage(session)
  const ratio = getContextRatio(usage)
  const compacting = useChatStore((state) => state.compacting[session.id] === true)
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
      <span ref={anchorRef} className={styles.anchor}>
        <IconButton
          icon={<IconDataOutline16 />}
          tooltip={t('sessionUsageTitle')}
          tooltipPlacement="bottom"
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
              aria-label={t('sessionUsageTitle')}
            >
              <div className={styles.head}>
                <div className={styles.headLeft}>
                  <IconDataOutline16 />
                  <span className={styles.title}>{t('sessionUsageTitle')}</span>
                  <span className={styles.badge}>{t('usageFree')}</span>
                </div>
                <span className={styles.total}>{formatCost(cost.total)}</span>
              </div>
              <div className={styles.sub}>{t('sessionUsagePricing')}</div>
              <div className={styles.groups}>
                {group(t('usageCacheHit'), cost.cacheRead)}
                {group(t('usageCacheMiss'), cost.cacheMiss)}
                {group(t('usageOutput'), cost.output)}
              </div>
              <div className={styles.footer}>
                <span className={clsx(ratio !== null && ratio >= WARN_RATIO && styles.warn)}>
                  {ratio === null
                    ? t('usageLengthUnknown')
                    : t('usageLengthUsed', { percent: ratio.toFixed(0) })}
                </span>
              </div>
              {/* 保留原有上下文压缩入口 */}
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
                <div className={styles.hint}>
                  {t('contextCompactKeep', { rounds: COMPACT_KEEP_ROUNDS })}
                </div>
              )}
            </div>,
            document.body
          )
        : null}
    </>
  )
}
