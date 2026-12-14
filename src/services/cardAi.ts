import { streamMessage } from './api/client.js'
import type { CreateMessageRequest } from './api/types.js'
import {
  cardRulesToPromptText,
  DEFAULT_CARD_RULES,
  DEFAULT_AI_DIRECT_PROMPT,
  DEFAULT_AI_FORMAT_PROMPT,
  type CardRuleInput,
} from './cardRules.js'

/**
 * AI 制卡转换：把助手回答交给模型改写/整理成卡片字段。
 * 走同一套 Messages API（流式收集正文），失败向上抛由制卡链路降级到下一个方式。
 */

// 内置提示词常量定义在 cardRules.js（避免 settings → cardAi → api → i18n 依赖环）
export { DEFAULT_AI_DIRECT_PROMPT, DEFAULT_AI_FORMAT_PROMPT }

const buildRequest = (system: string, content: string): CreateMessageRequest => ({
  model: 'deepseek-flash',
  system,
  messages: [{ role: 'user', content }],
  thinking: { type: 'disabled' },
  tools: [],
  safety_check: { level: 'high' },
})

/** 发起一次制卡转换请求，流式收集正文 */
const runCardAi = async (apiKey: string, system: string, content: string, signal?: AbortSignal) => {
  let text = ''
  for await (const event of streamMessage(apiKey, buildRequest(system, content), signal ?? new AbortController().signal)) {
    if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
      text += event.delta.text
    }
  }
  return text
}

/** AI 按规则格式转换：规则文本会注入提示词，返回改写后的文本（再交给提取规则解析） */
export const convertReplyWithAi = async (
  apiKey: string,
  reply: string,
  rules: CardRuleInput[],
  promptOverride?: string,
  signal?: AbortSignal
) => {
  const rulesText = cardRulesToPromptText(rules.length > 0 ? rules : DEFAULT_CARD_RULES)
  const prompt = (promptOverride?.trim() || DEFAULT_AI_FORMAT_PROMPT).replace('{rules}', rulesText)
  const text = await runCardAi(apiKey, prompt, reply, signal)
  if (!text.trim()) {
    throw new Error('empty AI response')
  }
  return text
}

/**
 * AI 直接整理：返回「【部位名】内容」格式的文本（再交给 parseLabeledFields 解析）。
 * `fieldsText` 是按当前字段映射生成的对照表：替换提示词里的 `{fields}` 占位符；
 * 模板里没写占位符时追加在末尾，保证模型始终知道该输出哪些部位。
 */
export const organizeReplyWithAi = async (
  apiKey: string,
  reply: string,
  fieldsText: string,
  promptOverride?: string,
  signal?: AbortSignal
) => {
  const template = promptOverride?.trim() || DEFAULT_AI_DIRECT_PROMPT
  const prompt = template.includes('{fields}')
    ? template.replace('{fields}', fieldsText)
    : `${template}\n\n${fieldsText}`
  const text = await runCardAi(apiKey, prompt, reply, signal)
  if (!text.trim()) {
    throw new Error('empty AI response')
  }
  return text
}
