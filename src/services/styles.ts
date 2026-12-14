import { create } from 'zustand'
import { createId } from '../utils/id.js'

/** 风格预设：附加到系统提示词末尾的回答风格偏好，按会话选用 */
export type StylePreset = { id: string; name: string; content: string }

/** 首次使用时预置的风格预设，均可编辑或删除 */
const SEED_STYLES: Omit<StylePreset, 'id'>[] = [
  {
    name: '费曼学习法',
    content:
      '回答风格：采用费曼学习法。我扮演讲解者，把要学的概念用最简单的语言（不堆术语、多用比喻和例子）讲给你听；你扮演老师，检查我的讲解，指出理解偏差和遗漏，并针对薄弱处追问，直到我能完整讲清为止。',
  },
  {
    name: '需求文档设计',
    content:
      '回答风格：以产品需求文档的形式输出。结构包括：背景与问题、目标与成功指标、用户与场景、功能需求（按优先级 P0/P1/P2 列出）、非功能需求、验收标准与风险。表述准确、可执行，不写空话；信息不足时先列出待确认的问题再给草案。',
  },
  {
    name: '提示词设计',
    content:
      '回答风格：作为提示词工程专家。针对我的目标产出结构化提示词：明确角色、任务、输入输出格式、约束与示例，使用清晰的分段与标记；解释关键设计取舍，并给出至少一个优化前后的对比版本。',
  },
]

const LIST_KEY = 'chat-demo:styles'
const SELECT_KEY = 'chat-demo:style-selection'

const readStyles = (): StylePreset[] => {
  try {
    const saved = JSON.parse(localStorage.getItem(LIST_KEY) ?? 'null') as StylePreset[] | null
    if (Array.isArray(saved)) {
      return saved.filter(
        (item) =>
          item && typeof item.id === 'string' && typeof item.name === 'string' && typeof item.content === 'string'
      )
    }
    // 未初始化时写入预置预设，之后用户可自由增删改
    const seeded = SEED_STYLES.map((preset) => ({ ...preset, id: createId() }))
    try {
      localStorage.setItem(LIST_KEY, JSON.stringify(seeded))
    } catch {
      // 存储不可用时仅本次会话内可用
    }
    return seeded
  } catch {
    return []
  }
}

const readSelection = (): Record<string, string> => {
  try {
    const saved = JSON.parse(localStorage.getItem(SELECT_KEY) ?? 'null')
    return saved && typeof saved === 'object' && !Array.isArray(saved)
      ? (saved as Record<string, string>)
      : {}
  } catch {
    return {}
  }
}

const writeSelection = (selection: Record<string, string>) => {
  try {
    localStorage.setItem(SELECT_KEY, JSON.stringify(selection))
  } catch {
    // 存储不可用时仅跳过持久化
  }
}

/** 风格预设与会话选择：仅存本地 localStorage，聊天与归档不涉及 */
export const useStyles = create<{ styles: StylePreset[] }>(() => ({ styles: readStyles() }))

const commitStyles = (styles: StylePreset[]) => {
  try {
    localStorage.setItem(LIST_KEY, JSON.stringify(styles))
  } catch {
    // 存储不可用时仅跳过持久化
  }
  useStyles.setState({ styles })
}

export const addStyle = (name: string, content: string) => {
  commitStyles([...useStyles.getState().styles, { id: createId(), name, content }])
}

export const updateStyle = (id: string, patch: { name?: string; content?: string }) => {
  commitStyles(useStyles.getState().styles.map((item) => (item.id === id ? { ...item, ...patch } : item)))
}

export const removeStyle = (id: string) => {
  commitStyles(useStyles.getState().styles.filter((item) => item.id !== id))
  // 删除预设时清掉指向它的会话选择
  const selection = readSelection()
  const next = Object.fromEntries(Object.entries(selection).filter(([, styleId]) => styleId !== id))
  writeSelection(next)
  useStyleSelection.setState({ selection: next })
}

/** 会话 → 风格预设 id 的选择记录：仅存本地，切换会话互不影响，未选择的会话无风格 */
export const useStyleSelection = create<{ selection: Record<string, string> }>(() => ({
  selection: readSelection(),
}))

export const setSessionStyle = (sessionId: string, styleId: string | null) => {
  const previous = useStyleSelection.getState().selection
  // 不用 delete：避免触发 V8 字典模式优化告警
  const selection = styleId
    ? { ...previous, [sessionId]: styleId }
    : Object.fromEntries(Object.entries(previous).filter(([id]) => id !== sessionId))
  writeSelection(selection)
  useStyleSelection.setState({ selection })
}

/** 当前会话选中的风格内容；未选择或预设已被删除时返回空串（无风格） */
export const getSessionStyleText = (sessionId: string | null | undefined): string => {
  if (!sessionId) {
    return ''
  }
  const styleId = useStyleSelection.getState().selection[sessionId]
  if (!styleId) {
    return ''
  }
  return useStyles.getState().styles.find((item) => item.id === styleId)?.content ?? ''
}
