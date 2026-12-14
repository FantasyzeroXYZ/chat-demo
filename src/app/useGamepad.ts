import { useEffect } from 'react'
import { showToast } from '../components/base/toastState.js'
import { useSettings } from '../services/settings.js'
import {
  collectFocusables,
  dispatchBack,
  ensureInitialFocus,
  findNextFocus,
  PAD_BUTTON,
  scrollByDirection,
  stickDirection,
  type PadDirection,
} from './gamepad.js'

/** D-pad 连发的首延与重复间隔（毫秒） */
const REPEAT_DELAY = 350
const REPEAT_INTERVAL = 120

const DIRECTIONS: PadDirection[] = ['up', 'down', 'left', 'right']

const DPAD_INDEX: Record<PadDirection, number> = {
  up: PAD_BUTTON.dpadUp,
  down: PAD_BUTTON.dpadDown,
  left: PAD_BUTTON.dpadLeft,
  right: PAD_BUTTON.dpadRight,
}

/**
 * 手柄交互：rAF 轮询 navigator.getGamepads，把按键映射成焦点导航动作。
 * 开关（settings.gamepadEnabled）关闭时不轮询、不给 <html> 挂焦点环类。
 */
export const useGamepad = () => {
  useEffect(() => {
    let frame = 0
    // 上一帧按下的按键索引：只在按下沿触发一次动作
    const previous = new Set<number>()
    // 方向按住的起始时间与上次移动时间（连发用）
    const repeat = new Map<PadDirection, { start: number; last: number }>()
    let html: HTMLElement | null = null
    // 焦点环跟踪：手柄导航的焦点可能没有 :focus 伪类（文档无系统焦点），直接给元素挂类
    let ringEl: HTMLElement | null = null

    const step = (time: number) => {
      frame = requestAnimationFrame(step)
      if (!useSettings.getState().gamepadEnabled) {
        return
      }
      const pads = navigator.getGamepads?.() ?? []
      const pad = pads.find((item) => item && item.connected)
      if (!pad) {
        return
      }
      // 焦点环只在手柄模式下生效
      html ??= document.documentElement
      if (!html.classList.contains('gamepad-focus')) {
        html.classList.add('gamepad-focus')
      }
      const active = document.activeElement
      if (active instanceof HTMLElement && active !== ringEl) {
        ringEl?.classList.remove('gamepad-ring')
        active.classList.add('gamepad-ring')
        ringEl = active
      }

      const pressed = (index: number) => pad.buttons[index]?.pressed === true

      // 当前激活的方向：摇杆优先，D-pad 补充
      const stick = stickDirection(pad.axes)
      const activeDirections = new Set<PadDirection>()
      if (stick) {
        activeDirections.add(stick)
      }
      for (const direction of DIRECTIONS) {
        if (pressed(DPAD_INDEX[direction])) {
          activeDirections.add(direction)
        }
      }

      // 方向导航：按下沿触发一次；按住超过首延后按固定间隔连发
      const moves: PadDirection[] = []
      for (const direction of activeDirections) {
        const entry = repeat.get(direction)
        if (!entry) {
          repeat.set(direction, { start: time, last: time })
          moves.push(direction)
        } else if (time - entry.start >= REPEAT_DELAY && time - entry.last >= REPEAT_INTERVAL) {
          entry.last = time
          moves.push(direction)
        }
      }
      // 清掉已松开的方向
      for (const direction of repeat.keys()) {
        if (!activeDirections.has(direction)) {
          repeat.delete(direction)
        }
      }
      if (moves.length > 0) {
        const candidates = collectFocusables()
        ensureInitialFocus(candidates)
        const current = document.activeElement instanceof HTMLElement ? document.activeElement : null
        for (const direction of moves) {
          const next = findNextFocus(
            direction,
            current && candidates.includes(current) ? current : null,
            candidates
          )
          next?.focus({ preventScroll: false })
        }
      }

      // 动作键：按下沿各触发一次
      const rising = (index: number) => pressed(index) && !previous.has(index)
      if (rising(PAD_BUTTON.a)) {
        const active = document.activeElement
        if (active instanceof HTMLElement) {
          active.click()
        }
      }
      if (rising(PAD_BUTTON.b)) {
        dispatchBack()
      }
      if (rising(PAD_BUTTON.l2)) {
        scrollByDirection('up')
      }
      if (rising(PAD_BUTTON.r2)) {
        scrollByDirection('down')
      }
      if (rising(PAD_BUTTON.start)) {
        void import('../components/settings/settingsDialogState.js').then((state) => {
          state.openSettings('general')
        })
      }
      previous.clear()
      for (const [index, button] of pad.buttons.entries()) {
        if (button?.pressed) {
          previous.add(index)
        }
      }
    }

    frame = requestAnimationFrame(step)

    const onConnect = () => {
      showToast({ key: 'gamepadConnected' })
    }
    const onDisconnect = () => {
      showToast({ key: 'gamepadDisconnected' })
    }
    window.addEventListener('gamepadconnected', onConnect)
    window.addEventListener('gamepaddisconnected', onDisconnect)

    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('gamepadconnected', onConnect)
      window.removeEventListener('gamepaddisconnected', onDisconnect)
      document.documentElement.classList.remove('gamepad-focus')
      ringEl?.classList.remove('gamepad-ring')
    }
  }, [])
}
