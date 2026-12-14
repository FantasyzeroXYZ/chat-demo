import { create } from 'zustand'
import type { LinkedMessage } from '../../i18n/index.js'

/** 轻提示：同一时间只显示一条，新的替换旧的，到时自动消失；文案在渲染时按当前语言翻译 */
type ToastState = { id: number; message: LinkedMessage | string | null; center: boolean }

export const useToast = create<ToastState>(() => ({ id: 0, message: null, center: false }))

const DURATION = 3000
/** 带链接时多留一些时间，方便点击 */
const LINK_DURATION = 5000
let timer = 0

/** center 为 true 时在页面正中显示（如顶栏开关切换提示） */
export const showToast = (message: LinkedMessage | string, options?: { center?: boolean }) => {
  window.clearTimeout(timer)
  useToast.setState((state) => ({ id: state.id + 1, message, center: !!options?.center }))
  const duration = typeof message !== 'string' && message.link ? LINK_DURATION : DURATION
  timer = window.setTimeout(() => useToast.setState({ message: null }), duration)
}
