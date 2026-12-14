/**
 * 手柄交互的纯逻辑部分：空间焦点导航候选收集与评分、返回键分发、滚动。
 * 不持有状态，供 useGamepad 的轮询循环调用，也便于单独验证。
 */

/** 手柄方向：与 D-pad 及左摇杆的推杆方向对应 */
export type PadDirection = 'up' | 'down' | 'left' | 'right'

const FOCUSABLE_SELECTOR = [
  'button',
  '[role="switch"]',
  '[role="tab"]',
  'a[href]',
  'input',
  'textarea',
  'select',
  '[tabindex]',
].join(',')

/** 收集视口内可见的可聚焦元素（原生 focus 可达，手柄导航直接落上去） */
export const collectFocusables = (): HTMLElement[] => {
  const elements = Array.from(document.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
  return elements.filter((element) => {
    if ((element as HTMLButtonElement).disabled) {
      return false
    }
    if (element.getAttribute('aria-hidden') === 'true') {
      return false
    }
    const rect = element.getBoundingClientRect()
    return rect.width > 0 && rect.height > 0
  })
}

const center = (element: HTMLElement) => {
  const rect = element.getBoundingClientRect()
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
}

/**
 * 空间导航评分：取当前元素中心往 direction 方向、且在同向锥形内的候选，
 * 按投影距离 + 垂直偏移打分取最小；无同向候选时返回 null。
 */
export const findNextFocus = (
  direction: PadDirection,
  current: HTMLElement | null,
  candidates: HTMLElement[]
): HTMLElement | null => {
  const from = current ? center(current) : { x: window.innerWidth / 2, y: window.innerHeight / 2 }
  let best: HTMLElement | null = null
  let bestScore = Infinity
  for (const candidate of candidates) {
    if (candidate === current) {
      continue
    }
    const to = center(candidate)
    const dx = to.x - from.x
    const dy = to.y - from.y
    const isHorizontal = direction === 'left' || direction === 'right'
    const primary = isHorizontal ? dx : dy
    const secondary = isHorizontal ? dy : dx
    // 同向锥形：主方向必须有正位移，且垂直偏移不超过主位移（约 45° 半角）
    const positive = direction === 'up' || direction === 'left' ? -primary : primary
    if (positive <= 0) {
      continue
    }
    if (Math.abs(secondary) > Math.abs(positive)) {
      continue
    }
    const score = positive + Math.abs(secondary) * 2
    if (score < bestScore) {
      bestScore = score
      best = candidate
    }
  }
  return best
}

/** 无焦点或焦点不可导航时，把焦点落到第一个候选上 */
export const ensureInitialFocus = (candidates: HTMLElement[]) => {
  const active = document.activeElement
  if (active instanceof HTMLElement && candidates.includes(active)) {
    return
  }
  candidates[0]?.focus({ preventScroll: true })
}

/** B 键返回：模拟 Escape，复用 Modal openModals 栈与 useDismiss 的「关最上层」逻辑 */
export const dispatchBack = () => {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
}

/** 找当前视口中央所在的可滚动容器（消息列表）；找不到时回退 document.scrollingElement */
const findScrollContainer = (): HTMLElement | null => {
  const elements = Array.from(document.querySelectorAll<HTMLElement>('*'))
  for (const element of elements) {
    const rect = element.getBoundingClientRect()
    if (rect.top > window.innerHeight / 2 || rect.bottom < window.innerHeight / 2) {
      continue
    }
    if (element.scrollHeight > element.clientHeight + 40 && element.clientHeight > 200) {
      const style = getComputedStyle(element)
      if (style.overflowY === 'auto' || style.overflowY === 'scroll' || style.overflow === 'auto') {
        return element
      }
    }
  }
  return document.scrollingElement as HTMLElement | null
}

/** L2/R2 滚动：按视口高度的一定比例翻页 */
export const scrollByDirection = (direction: 'up' | 'down', container?: HTMLElement | null) => {
  const target = container ?? findScrollContainer()
  if (!target) {
    return
  }
  target.scrollBy({ top: direction === 'down' ? window.innerHeight * 0.6 : -window.innerHeight * 0.6, behavior: 'smooth' })
}

/** 标准手柄按钮索引（Xbox 布局） */
export const PAD_BUTTON = {
  a: 0,
  b: 1,
  l2: 6,
  r2: 7,
  start: 9,
  dpadUp: 12,
  dpadDown: 13,
  dpadLeft: 14,
  dpadRight: 15,
} as const

/** 读摇杆方向（死区 0.5）；未推动时返回 null */
export const stickDirection = (axes: readonly number[]): PadDirection | null => {
  const [x = 0, y = 0] = axes
  if (Math.abs(x) < 0.5 && Math.abs(y) < 0.5) {
    return null
  }
  if (Math.abs(y) >= Math.abs(x)) {
    return y < 0 ? 'up' : 'down'
  }
  return x < 0 ? 'left' : 'right'
}
