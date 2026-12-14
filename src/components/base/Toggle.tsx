import clsx from 'clsx'
import styles from './Toggle.module.css'

/** 拨动开关：替代「开启 / 关闭」下拉，点击整体切换 */
export const Toggle = ({
  checked,
  onChange,
  ariaLabel,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  ariaLabel: string
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    title={ariaLabel}
    className={clsx(styles.toggle, checked && styles.checked)}
    onClick={() => onChange(!checked)}
  >
    <span className={styles.knob} />
  </button>
)
