import { create } from 'zustand'
import { createId } from '../utils/id.js'

/** 提示词类型：text 原样插入；template 用 {{名称}} 标记空白，使用时逐项填写 */
export type PromptKind = 'text' | 'template'

/** 用户保存的提示词：标题便于辨认，内容为插入输入框的正文或填空模板 */
export type Prompt = { id: string; title: string; content: string; kind: PromptKind }

/** 模板空白标记：{{名称}}，名称不含花括号 */
const PLACEHOLDER = /\{\{\s*([^{}]+?)\s*\}\}/g

/** 提取模板里的空白名称，按出现顺序去重 */
export const getPromptFields = (content: string): string[] => {
  const fields: string[] = []
  for (const match of content.matchAll(PLACEHOLDER)) {
    const name = match[1].trim()
    if (name && !fields.includes(name)) {
      fields.push(name)
    }
  }
  return fields
}

/** 用用户填写的值替换模板空白；未填的留空 */
export const fillPrompt = (content: string, values: Record<string, string>): string =>
  content.replace(PLACEHOLDER, (_, name: string) => values[name.trim()] ?? '')

const KEY = 'chat-demo:prompts'

const read = (): Prompt[] => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Prompt[] | null
    return Array.isArray(saved)
      ? saved
          .filter(
            (item) =>
              item &&
              typeof item.id === 'string' &&
              typeof item.title === 'string' &&
              typeof item.content === 'string'
          )
          // 旧数据没有 kind，按原样复用的文本提示词处理
          .map((item) => ({
            id: item.id,
            title: item.title,
            content: item.content,
            kind: item.kind === 'template' ? ('template' as const) : ('text' as const),
          }))
      : []
  } catch {
    return []
  }
}

const write = (prompts: Prompt[]) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(prompts))
  } catch {
    // 存储不可用时仅跳过持久化，内存中的列表仍可用
  }
}

/** 提示词列表：仅存本地 localStorage，聊天与归档不涉及 */
export const usePrompts = create<{ prompts: Prompt[] }>(() => ({ prompts: read() }))

const commit = (prompts: Prompt[]) => {
  write(prompts)
  usePrompts.setState({ prompts })
}

export const addPrompt = (title: string, content: string, kind: PromptKind = 'text') => {
  commit([...usePrompts.getState().prompts, { id: createId(), title, content, kind }])
}

export const removePrompt = (id: string) => {
  commit(usePrompts.getState().prompts.filter((item) => item.id !== id))
}
