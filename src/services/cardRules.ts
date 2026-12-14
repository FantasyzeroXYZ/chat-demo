/** 制卡提取规则：把助手回答按预置正则拆进卡片的各个「部位」，部位再经字段映射落到 Anki 字段 */

/** 卡片部位：正则/AI 提取的目标；部位与 Anki 字段的对应由设置里的字段映射决定 */
export type CardSlot = 'front' | 'back' | 'source' | 'note' | 'tags'

export const CARD_SLOTS: CardSlot[] = ['front', 'back', 'source', 'note', 'tags']

/** 结构化规则项：slot 为卡片部位，pattern 为正则文本 */
export type CardRuleInput = { slot: CardSlot; pattern: string }

export type CardRule = {
  slot: CardSlot
  regex: RegExp
}

export type CardRuleResult = {
  /** 部位 → 提取文本（原始文本，未转 HTML；不含 tags） */
  slots: Partial<Record<CardSlot, string>>
  /** 提取到的标签（tags 部位命中时） */
  tags: string[]
}

/** 默认提取规则：设置未改动时预填，AI 转换方式的提示词也引用它 */
export const DEFAULT_CARD_RULES: CardRuleInput[] = [
  { slot: 'front', pattern: '【问题】(.+)' },
  { slot: 'back', pattern: '【答案】([\\s\\S]+?)(?=\\n【标签】|$)' },
  { slot: 'tags', pattern: '【标签】(.+)' },
]

/** AI 按规则格式转换的内置提示词：`{rules}` 占位符会被替换为当前提取规则文本 */
export const DEFAULT_AI_FORMAT_PROMPT = `你是 Anki 制卡助手。把用户提供的回答原文改写成符合提取规则的结构化文本，不解释、不添加额外内容，直接输出改写结果。提取规则如下（字段名=提取正则）：
{rules}
要求：保留原回答中的事实，不要编造；【问题】用疑问句概括提问；【答案】精炼但完整；【标签】给出 1-4 个主题词，用逗号分隔。`

/** AI 直接整理的内置提示词：`{fields}` 占位符会被替换为当前字段映射生成的部位对照表 */
export const DEFAULT_AI_DIRECT_PROMPT = `你是 Anki 制卡助手。把用户提供的回答整理成 Anki 卡片字段。每个字段一段，格式为「【部位名】内容」，内容可跨行。本次需要的部位与对应 Anki 字段如下：
{fields}
正面用疑问句，背面精炼完整；标签给 1-4 个主题词，用逗号分隔。不要解释，不要输出部位以外的内容，不要编造事实。`

/**
 * 按当前字段映射生成「部位 → Anki 字段」对照表文本，供 AI 提示词的 `{fields}` 占位符。
 * 来源/笔记部位仅在映射了 Anki 字段时列出；媒体字段（音频/图片/视频）直取现有文件，不参与整理。
 */
export const buildSlotFieldsText = (mapping: {
  front: string
  back: string
  source: string
  note: string
}): string => {
  const lines = [`【正面】写入字段 ${mapping.front}`, `【背面】写入字段 ${mapping.back}`]
  if (mapping.source) {
    lines.push(`【来源】写入字段 ${mapping.source}`)
  }
  if (mapping.note) {
    lines.push(`【笔记】写入字段 ${mapping.note}`)
  }
  lines.push('【标签】作为笔记标签（不占用字段）')
  return lines.join('\n')
}

/** 规则列表转文本（每行「部位=正则」），供 AI 提示词注入 */
export const cardRulesToText = (rules: CardRuleInput[]) =>
  rules.map((rule) => `${rule.slot}=${rule.pattern}`).join('\n')

const SLOT_NAMES: Record<CardSlot, string> = {
  front: 'Front',
  back: 'Back',
  source: 'Source',
  note: 'Note',
  tags: 'Tags',
}

/** 规则列表转 AI 提示词用文本：部位用通用英文名并附中文别名，模型输出按部位标记 */
export const cardRulesToPromptText = (rules: CardRuleInput[]) =>
  rules
    .map((rule) => `${SLOT_NAMES[rule.slot]}/${rule.slot}=${rule.pattern}`)
    .join('\n')

/** 旧版「字段名=正则」文本迁移：字段名映射为部位，映射不出的忽略 */
export const cardRulesFromLegacy = (text: string): CardRuleInput[] => {
  const rules: CardRuleInput[] = []
  for (const line of text.split(/\r?\n/)) {
    const raw = line.trim()
    if (!raw || raw.startsWith('#')) {
      continue
    }
    const eq = raw.indexOf('=')
    if (eq <= 0) {
      continue
    }
    const slot = slotFromLegacyName(raw.slice(0, eq).trim())
    const pattern = raw.slice(eq + 1).trim()
    if (slot && pattern) {
      rules.push({ slot, pattern })
    }
  }
  return rules
}

/** 旧版字段名 → 部位：固定保留名与常见中英文别名 */
const slotFromLegacyName = (name: string): CardSlot | null => {
  const key = name.trim().toLowerCase()
  if (key === 'front' || key === '正面' || key === '问题') {
    return 'front'
  }
  if (key === 'back' || key === '背面' || key === '答案') {
    return 'back'
  }
  if (key === 'source' || key === '来源') {
    return 'source'
  }
  if (key === 'note' || key === '笔记') {
    return 'note'
  }
  if (key === 'tags' || key === '标签') {
    return 'tags'
  }
  return null
}

/** 上一版结构化规则（field 为 Anki 字段名）迁移：按映射字段名或保留名推断部位 */
export const normalizeRuleList = (
  items: unknown,
  mapping: { front?: string; back?: string; source?: string; note?: string }
): CardRuleInput[] => {
  if (!Array.isArray(items)) {
    return []
  }
  const rules: CardRuleInput[] = []
  for (const item of items) {
    if (!item || typeof item !== 'object') {
      continue
    }
    const raw = item as { field?: unknown; slot?: unknown; pattern?: unknown }
    const pattern = typeof raw.pattern === 'string' ? raw.pattern : ''
    if (!pattern) {
      continue
    }
    if (typeof raw.slot === 'string' && (CARD_SLOTS as string[]).includes(raw.slot)) {
      rules.push({ slot: raw.slot as CardSlot, pattern })
      continue
    }
    if (typeof raw.field !== 'string') {
      continue
    }
    const slot =
      slotFromLegacyName(raw.field) ??
      (mapping.front && raw.field === mapping.front
        ? 'front'
        : mapping.back && raw.field === mapping.back
          ? 'back'
          : mapping.source && raw.field === mapping.source
            ? 'source'
            : mapping.note && raw.field === mapping.note
              ? 'note'
              : null)
    if (slot) {
      rules.push({ slot, pattern })
    }
  }
  return rules
}

/** 编译结构化规则：pattern 支持 /pattern/flags 或裸正则，非法项忽略 */
export const parseCardRules = (rules: CardRuleInput[]): CardRule[] => {
  const compiled: CardRule[] = []
  for (const { slot, pattern } of rules) {
    if (!slot || !pattern) {
      continue
    }
    const literal = /^\/(.*)\/([a-z]*)$/s.exec(pattern)
    try {
      const regex = literal
        ? new RegExp(literal[1], literal[2].replace(/[gyu]/g, ''))
        : new RegExp(pattern, 'm')
      compiled.push({ slot, regex })
    } catch {
      // 非法正则忽略该项，不阻塞其余规则
    }
  }
  return compiled
}

/**
 * 对回答正文逐条应用规则，取首次匹配：有捕获组用第 1 组，否则用整个匹配。
 * tags 部位拆为标签列表，其余部位返回原始文本。
 */
export const applyCardRules = (text: string, rules: CardRule[]): CardRuleResult => {
  const slots: Partial<Record<CardSlot, string>> = {}
  let tags: string[] = []
  for (const { slot, regex } of rules) {
    const match = regex.exec(text)
    if (!match) {
      continue
    }
    const value = (match[1] ?? match[0]).trim()
    if (!value) {
      continue
    }
    if (slot === 'tags') {
      if (tags.length === 0) {
        tags = value
          .split(/[,，、\s]+/)
          .map((tag) => tag.trim())
          .filter(Boolean)
      }
    } else if (!(slot in slots)) {
      slots[slot] = value
    }
  }
  return { slots, tags }
}

/**
 * 解析 AI 直接整理的输出：约定每段「【部位名】内容」（部位中英文别名均可），内容可跨行。
 * 标签部位拆为列表，其余按部位返回原始文本。
 */
export const parseLabeledFields = (text: string): CardRuleResult => {
  const slots: Partial<Record<CardSlot, string>> = {}
  let tags: string[] = []
  const pattern = /【([^【】]{1,40})】\s*([\s\S]*?)(?=【[^【】]{1,40}】|$)/g
  for (const match of text.matchAll(pattern)) {
    const slot = slotFromLegacyName(match[1].trim())
    const value = match[2].trim()
    if (!slot || !value) {
      continue
    }
    if (slot === 'tags') {
      if (tags.length === 0) {
        tags = value
          .split(/[,，、\s]+/)
          .map((tag) => tag.trim())
          .filter(Boolean)
      }
    } else if (!(slot in slots)) {
      slots[slot] = value
    }
  }
  return { slots, tags }
}
