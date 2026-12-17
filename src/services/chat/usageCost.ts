import type { ChatModel, MessageUsage } from '../api/types.js'
import { getVisibleMessages } from './branches.js'
import type { Session } from './types.js'

/**
 * 本轮消耗额度：价格取自 DeepSeek 官方「模型 & 价格」页（元 / 百万 tokens）。
 * https://api-docs.deepseek.com/zh-cn/quick_start/pricing
 * 高峰时段单价：flash 0.04 / 2 / 8，v4-pro 0.30 / 9 / 27（缓存命中 / 未命中 / 输出）。
 * 空闲时段价格为高峰的一半。按消息创建时刻判断高峰或空闲，浮层显示对应价格与时段。
 * usage 三字段与价格项一一对应（cache_creation 当前恒为 0）。
 */
type Prices = { cacheRead: number; input: number; output: number }
const PEAK_PRICES: Record<ChatModel, Prices> = {
  'deepseek-flash': { cacheRead: 0.04, input: 2, output: 8 },
  'deepseek-v4-pro': { cacheRead: 0.3, input: 9, output: 27 },
}

/**
 * 中国法定节假日（北京时间，日期字符串 YYYY-MM-DD）。官方规定节假日全天为空闲时段，
 * 前端无法自动获知，在此维护已知日期；未列出的节假日会按普通工作日时段计算。
 */
const HOLIDAYS: ReadonlySet<string> = new Set<string>([])

/** 北京时间（UTC+8）的年月日与小时、星期；不依赖运行环境时区 */
const beijingParts = (timestamp: number) => {
  // 先偏移到北京时间，再用 UTC 取值，避免本地时区差异
  const shifted = new Date(timestamp + 8 * 60 * 60 * 1000)
  const date = `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}-${String(shifted.getUTCDate()).padStart(2, '0')}`
  return {
    date,
    hour: shifted.getUTCHours(),
    /** 0=周日，6=周六 */
    weekday: shifted.getUTCDay(),
  }
}

/** 是否高峰时段：北京时间工作日 9:00-12:00、14:00-18:00（节假日与周末全天空闲） */
export const isPeakTime = (timestamp: number): boolean => {
  const { date, hour, weekday } = beijingParts(timestamp)
  if (weekday === 0 || weekday === 6 || HOLIDAYS.has(date)) {
    return false
  }
  return (hour >= 9 && hour < 12) || (hour >= 14 && hour < 18)
}

export type CostItem = {
  /** 单价：元 / 百万 tokens */
  price: number
  tokens: number
  /** 金额：元 */
  amount: number
}

export type UsageCost = {
  free: boolean
  /** 该轮是否处于高峰时段 */
  peak: boolean
  total: number
  cacheRead: CostItem
  cacheMiss: CostItem
  output: CostItem
}

const item = (price: number, tokens: number): CostItem => ({
  price,
  tokens,
  amount: (price * tokens) / 1_000_000,
})

/**
 * 由一轮回复的 usage、模型与创建时刻计算各项费用。
 * 无 usage 时返回 null；历史消息缺模型字段时按默认 flash 处理。
 */
export const calcUsageCost = (
  usage: MessageUsage | undefined,
  model: ChatModel | null,
  createdAt: number
): UsageCost | null => {
  if (!usage) {
    return null
  }
  const peak = isPeakTime(createdAt)
  const factor = peak ? 1 : 0.5
  const prices = PEAK_PRICES[model ?? 'deepseek-flash']
  const cacheRead = item(prices.cacheRead * factor, usage.cache_read_input_tokens)
  const cacheMiss = item(prices.input * factor, usage.input_tokens)
  const output = item(prices.output * factor, usage.output_tokens)
  return {
    free: false,
    peak,
    total: cacheRead.amount + cacheMiss.amount + output.amount,
    cacheRead,
    cacheMiss,
    output,
  }
}

/** 会话累计消耗：把当前分支每条带 usage 的回复按各自模型与时段计价后累加 */
export type SessionCost = UsageCost & { rounds: number }

export const calcSessionCost = (session: Session): SessionCost => {
  const empty = (): CostItem => ({ price: 0, tokens: 0, amount: 0 })
  const result: SessionCost = {
    free: false,
    peak: false,
    total: 0,
    rounds: 0,
    cacheRead: empty(),
    cacheMiss: empty(),
    output: empty(),
  }
  for (const message of getVisibleMessages(session)) {
    if (message.role !== 'assistant' || !message.usage) {
      continue
    }
    const cost = calcUsageCost(message.usage, message.model, message.createdAt)
    if (!cost) {
      continue
    }
    result.rounds++
    for (const key of ['cacheRead', 'cacheMiss', 'output'] as const) {
      result[key].tokens += cost[key].tokens
      result[key].amount += cost[key].amount
    }
    result.total += cost.total
  }
  // 累计消耗跨多个时段与模型，单价以加权平均展示（金额/token 折算到每百万）
  for (const key of ['cacheRead', 'cacheMiss', 'output'] as const) {
    const part = result[key]
    part.price = part.tokens > 0 ? (part.amount / part.tokens) * 1_000_000 : 0
  }
  return result
}

/** 金额展示：与官方一致保留 8 位小数并去掉末尾 0，0 显示 0 */
export const formatCost = (amount: number): string => {
  const text = amount.toFixed(8).replace(/0+$/, '').replace(/\.$/, '')
  return text === '' || text === '-0' ? '0' : text
}

/** token 用量展示：千分位 */
export const formatTokenCount = (value: number): string => value.toLocaleString('en-US')
