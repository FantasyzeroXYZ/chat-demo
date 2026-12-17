import type { ChatModel, MessageUsage } from '../api/types.js'

/**
 * 本轮消耗额度：价格取自 DeepSeek 官方「模型 & 价格」页高峰时段单价（元 / 百万 tokens）。
 * https://api-docs.deepseek.com/zh-cn/quick_start/pricing
 * 空闲时段为高峰的一半；界面按官网示例固定展示高峰口径并提示可错峰。
 * usage 的 input/cache_read/output 三字段与价格项一一对应（cache_creation 当前恒为 0）。
 */
const PEAK_PRICES: Record<ChatModel, { cacheRead: number; input: number; output: number }> = {
  'deepseek-flash': { cacheRead: 0.04, input: 2, output: 8 },
  'deepseek-v4-pro': { cacheRead: 0.3, input: 9, output: 27 },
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

/** 由一轮回复的 usage 与模型计算各项费用；无 usage 时返回 null */
export const calcUsageCost = (
  usage: MessageUsage | undefined,
  model: ChatModel | null
): UsageCost | null => {
  if (!usage) {
    return null
  }
  // 历史消息缺模型字段时按默认 flash 处理
  const prices = PEAK_PRICES[model ?? 'deepseek-flash']
  const cacheRead = item(prices.cacheRead, usage.cache_read_input_tokens)
  const cacheMiss = item(prices.input, usage.input_tokens)
  const output = item(prices.output, usage.output_tokens)
  return {
    free: false,
    total: cacheRead.amount + cacheMiss.amount + output.amount,
    cacheRead,
    cacheMiss,
    output,
  }
}

/** 金额展示：与官方一致保留 8 位小数并去掉末尾 0，0 显示 0 */
export const formatCost = (amount: number): string => {
  const text = amount.toFixed(8).replace(/0+$/, '').replace(/\.$/, '')
  return text === '' || text === '-0' ? '0' : text
}

/** token 用量展示：千分位 */
export const formatTokenCount = (value: number): string => value.toLocaleString('en-US')
