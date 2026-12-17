import { create } from 'zustand'

/**
 * Anki 收集栏：把各处预览/回答内容汇集到一个手动整理的草稿区。
 * 字段值存纯文本（便于用户复制、截取、拼接），提交制卡时再转 HTML。
 */
type AnkiCollectState = {
  open: boolean
  /** 字段名 → 纯文本草稿 */
  fields: Record<string, string>
  tags: string
  openPanel: () => void
  closePanel: () => void
  togglePanel: () => void
  /** 往字段追加内容（已有内容用换行分隔），供「导入到收集栏」使用 */
  addToField: (name: string, content: string) => void
  setField: (name: string, value: string) => void
  setTags: (tags: string) => void
  clearFields: () => void
}

export const useAnkiCollect = create<AnkiCollectState>((set) => ({
  open: false,
  fields: {},
  tags: '',
  openPanel: () => set({ open: true }),
  closePanel: () => set({ open: false }),
  togglePanel: () => set((state) => ({ open: !state.open })),
  addToField: (name, content) =>
    set((state) => {
      const previous = state.fields[name] ?? ''
      const next = previous ? `${previous}\n\n${content}` : content
      return { fields: { ...state.fields, [name]: next } }
    }),
  setField: (name, value) =>
    set((state) => ({ fields: { ...state.fields, [name]: value } })),
  setTags: (tags) => set({ tags }),
  clearFields: () => set({ fields: {}, tags: '' }),
}))
