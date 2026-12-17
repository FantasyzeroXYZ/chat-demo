import clsx from 'clsx'
import { useTranslate } from '../../i18n/index.js'
import {
  formatCost,
  formatTokenCount,
  type UsageCost,
} from '../../services/chat/usageCost.js'
import { IconDataOutline16 } from '../base/icons.js'
import styles from './CostPanel.module.css'

/** 消耗额度面板内容：标题 + 总额 + 时段说明 + 三组明细 + 底栏。浮层与底部抽屉共用。 */
export const CostPanel = ({
  cost,
  title,
  pricing,
  notice,
  footer,
  extra,
  className,
}: {
  cost: UsageCost
  title: string
  pricing: string
  /** 时段提示；有值时显示在价格说明下的浅色条内 */
  notice?: string
  footer?: string
  /** 面板底部附加内容（如上下文压缩入口） */
  extra?: React.ReactNode
  className?: string
}) => {
  const t = useTranslate()
  const groups = [
    { main: t('usageInputGroup'), sub: t('usageCacheHit'), item: cost.cacheRead },
    { main: t('usageInputGroup'), sub: t('usageCacheMiss'), item: cost.cacheMiss },
    { main: t('usageOutput'), sub: '', item: cost.output },
  ]
  return (
    <div className={clsx(styles.panel, className)}>
      <div className={styles.head}>
        <div className={styles.headLeft}>
          <IconDataOutline16 />
          <span className={styles.title}>{title}</span>
          <span className={styles.badge}>{t('usageFree')}</span>
        </div>
        <span className={styles.total}>
          {formatCost(cost.total)} <span className={styles.unit}>{t('usageYuan')}</span>
        </span>
      </div>
      <div className={styles.sub}>{pricing}</div>
      {notice ? <div className={styles.notice}>{notice}</div> : null}
      <div className={styles.card}>
        {groups.map((group, index) => (
          <div key={index} className={styles.group}>
            <div className={styles.groupTitle}>
              <span className={styles.groupMain}>{group.main}</span>
              {group.sub ? <span className={styles.groupSub}>{group.sub}</span> : null}
            </div>
            <div className={styles.lines}>
              <div className={styles.line}>
                <span className={styles.label}>{t('usageUnitPrice')}</span>
                <span className={styles.value}>
                  {t('usagePricePerMillion', { price: group.item.price })}
                </span>
              </div>
              <div className={styles.line}>
                <span className={styles.label}>{t('usageAmount')}</span>
                <span className={styles.value}>
                  {t('usageTokens', { count: formatTokenCount(group.item.tokens) })}
                </span>
              </div>
              <div className={styles.line}>
                <span className={styles.label}>{t('usageSubtotal')}</span>
                <span className={styles.value}>{formatCost(group.item.amount)}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
      {footer ? (
        <div className={styles.footer}>
          <span className={styles.spinner} aria-hidden="true" />
          {footer}
        </div>
      ) : null}
      {extra}
    </div>
  )
}
