import clsx from 'clsx'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslate } from '../../i18n/index.js'
import {
  formatTokens,
  getContextRatio,
  getContextUsage,
  MAX_OUTPUT_TOKENS,
} from '../../services/chat/contextUsage.js'
import { COMPACT_KEEP_ROUNDS } from '../../services/chat/compaction.js'
import { cancelCompaction, compactContext, useChatStore } from '../../services/chat/store.js'
import type { Session } from '../../services/chat/types.js'
import { useAnchoredPosition, useDismiss } from '../base/anchored.js'
import { showToast } from '../base/toastState.js'
import styles from './ContextMeter.module.css'

/** 超过该比例后数字转为警示色，提示考虑压缩 */
const WARN_RATIO = 80

/**
 * 上下文占用指示器：数值取当前分支最近一轮响应的 usage（官方口径：总输入 = 未命中 + 缓存命中，
 * 再加上本轮输出，输出会作为历史进入下一轮）。浮层里可主动把更早的对话压缩成摘要。
 */
export const ContextMeter = ({ session }: { session: Session }) => {
  const t = useTranslate()
  const usage = getContextUsage(session)
  const ratio = getContextRatio(usage)
  const compacting = useChatStore((state) => state.compacting[session.id] === true)
  const [open, setOpen] = useState(false)
  const { anchorRef, floatingRef, position } = useAnchoredPosition<HTMLSpanElement, HTMLDivElement>(
    open,
    { side: 'bottom', align: 'end', offset: 8 }
  )
  useDismiss(open, [anchorRef, floatingRef], () => setOpen(false))

  const remaining = usage.used === null ? null : Math.max(0, usage.window - usage.used)
  // 压缩后的 usage 属于压缩前那一轮，明细同样已经过期，统一显示为未知
  const detail = (value: number) => (usage.afterCompaction ? null : value)
  const rows = [
    { label: t('contextUsageInput'), value: detail(usage.input) },
    { label: t('contextUsageCached'), value: detail(usage.cached) },
    { label: t('contextUsageOutput'), value: detail(usage.output) },
    { label: t('contextUsageWindow'), value: usage.window },
    { label: t('contextUsageRemaining'), value: remaining },
  ]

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

  return (
    <>
      <span ref={anchorRef} className={styles.anchor}>
        <button
          type="button"
          className={clsx(styles.meter, ratio !== null && ratio >= WARN_RATIO && styles.warn)}
          aria-label={t('contextUsageTitle')}
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          {/* 进度条形式：条形占用 + 数值；无 usage（如导入的历史）时只显示空条 */}
          <span className={styles.miniBar}>
            <span
              className={clsx(styles.miniFill, ratio !== null && ratio >= WARN_RATIO && styles.fillWarn)}
              style={{ width: `${Math.min(100, ratio ?? 0)}%` }}
            />
          </span>
          {usage.used === null ? null : formatTokens(usage.used)}
        </button>
      </span>
      {open
        ? createPortal(
            <div
              ref={floatingRef}
              className={styles.panel}
              style={{ left: position?.left, top: position?.top }}
              role="dialog"
              aria-label={t('contextUsageTitle')}
            >
              <div className={styles.head}>
                <span className={styles.title}>{t('contextUsageTitle')}</span>
                <span
                  className={clsx(
                    styles.percent,
                    ratio !== null && ratio >= WARN_RATIO && styles.warn
                  )}
                >
                  {ratio === null ? t('contextUsageUnknown') : `${ratio.toFixed(1)}%`}
                </span>
              </div>
              <div className={styles.bar}>
                <div
                  className={clsx(
                    styles.fill,
                    ratio !== null && ratio >= WARN_RATIO && styles.fillWarn
                  )}
                  style={{ width: `${Math.min(100, ratio ?? 0)}%` }}
                />
              </div>
              <div className={styles.total}>
                {usage.used === null ? t('contextUsageUnknown') : formatTokens(usage.used)}
                <span className={styles.window}> / {formatTokens(usage.window)}</span>
              </div>
              <dl className={styles.detail}>
                {rows.map((row) => (
                  <div key={row.label} className={styles.row}>
                    <dt className={styles.label}>{row.label}</dt>
                    <dd className={styles.value}>
                      {row.value === null ? t('contextUsageUnknown') : formatTokens(row.value)}
                    </dd>
                  </div>
                ))}
                <div className={styles.row}>
                  <dt className={styles.label}>{t('contextUsageMaxOutput')}</dt>
                  <dd className={styles.value}>{formatTokens(MAX_OUTPUT_TOKENS)}</dd>
                </div>
              </dl>
              <div className={styles.hint}>
                {usage.afterCompaction || session.compaction
                  ? t('contextUsageCompacted')
                  : t('contextUsageHint')}
              </div>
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
