import type { MessageUsage } from '../api/types.js'
import { getVisibleMessages } from './branches.js'
import type { AssistantMessage, Session } from './types.js'

/**
 * 上下文窗口与最大输出长度取自 DeepSeek 官方「模型 & 价格」页：
 * deepseek-flash / deepseek-v4-pro 均为 1M 上下文、最大 384K 输出。
 * https://api-docs.deepseek.com/zh-cn/quick_start/pricing
 */
export const CONTEXT_WINDOW = 1_000_000
export const MAX_OUTPUT_TOKENS = 384_000

/**
 * 官方 Messages API 文档：总输入 = input_tokens + cache_read_input_tokens + cache_creation_input_tokens，
 * 其中 input_tokens 只统计未命中缓存的部分；流式响应以最后一个 message_delta.usage 为准。
 * https://api-docs.deepseek.com/zh-cn/api/create-message
 */
export const getInputTokens = (usage: MessageUsage) =>
  usage.input_tokens + usage.cache_creation_input_tokens + usage.cache_read_input_tokens

/** 一轮结束后的上下文规模：总输入 + 本轮输出（输出会作为历史进入下一轮） */
export const getUsageTokens = (usage: MessageUsage) => getInputTokens(usage) + usage.output_tokens

export type ContextUsage = {
  /** 当前上下文的 token 数；没有 usage 或压缩后尚未产生新 usage 时为 null */
  used: number | null
  window: number
  maxOutput: number
  /** 未命中缓存的输入 token */
  input: number
  /** 命中上下文缓存的输入 token */
  cached: number
  /** 本轮输出 token（含思考） */
  output: number
  /** 压缩之后还没有新的请求，usage 仍是压缩前的旧值 */
  afterCompaction: boolean
}

/**
 * 从当前分支最近一条带 usage 的回复推算上下文占用。
 * 压缩后旧 usage 已经不代表实际发送量，此时返回 null，等下一次请求更新。
 */
export const getContextUsage = (session: Session): ContextUsage => {
  const base = { window: CONTEXT_WINDOW, maxOutput: MAX_OUTPUT_TOKENS, afterCompaction: false }
  const path = getVisibleMessages(session)
  let latest: AssistantMessage | undefined
  for (let index = path.length - 1; index >= 0; index--) {
    const message = path[index]
    if (message.role === 'assistant' && message.usage) {
      latest = message
      break
    }
  }
  if (!latest?.usage) {
    return { ...base, used: null, input: 0, cached: 0, output: 0 }
  }
  const usage = latest.usage
  const { compaction } = session
  // 边界不在当前分支时压缩不生效，旧 usage 仍代表真实上下文
  const compacted = compaction !== undefined && path.some((m) => m.id === compaction.upToMessageId)
  const afterCompaction = compacted && latest.createdAt <= compaction.createdAt
  return {
    ...base,
    used: afterCompaction ? null : getUsageTokens(usage),
    input: usage.input_tokens,
    cached: usage.cache_read_input_tokens,
    output: usage.output_tokens,
    afterCompaction,
  }
}

/** 12000 → 12K、1500000 → 1.5M；小于 1000 直接显示原数 */
export const formatTokens = (value: number): string => {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1)}M`
  }
  if (value >= 1000) {
    return `${(value / 1000).toFixed(value >= 100_000 ? 0 : 1)}K`
  }
  return String(value)
}

/** 占用百分比（0–100，保留一位小数）；未知返回 null */
export const getContextRatio = (usage: ContextUsage): number | null =>
  usage.used === null ? null : Math.min(100, (usage.used / usage.window) * 100)
