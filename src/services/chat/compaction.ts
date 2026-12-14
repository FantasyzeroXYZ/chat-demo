import { getReplyText } from './reply.js'
import type { AssistantMessage, UserMessage } from './types.js'

/**
 * 服务端不提供压缩参数（Messages API 是无状态的，历史完全由客户端管理），
 * 因此参考通用的会话压缩做法：把最旧的一段历史折叠成一条摘要，保留最近若干轮原文。
 * 摘要需要保住后续对话仍然依赖的事实，而不是简单概括。
 */
export const COMPACT_SYSTEM_PROMPT = `你负责压缩一段对话历史。把下面的对话整理成一份供后续对话继续使用的摘要。

要求：
- 只输出摘要正文，不要寒暄、不要复述要求、不要加代码块围栏；
- 保留：用户的目标与约束、已经达成的结论与决定、关键事实与数据、专有名词与文件名、尚未完成的事项；
- 丢弃：寒暄、重复表述、与结论无关的推理过程、已经被推翻的方案；
- 按主题分段，每段前用「- 」开头，总长度控制在 400 字以内；
- 涉及代码时保留函数名、文件路径和关键接口，不要贴完整代码。`

/** 压缩时保留最近几轮原文，更早的轮次折叠成摘要 */
export const COMPACT_KEEP_ROUNDS = 4

/** 把待压缩的轮次转成纯文本；只取可见正文，工具调用与思考过程不进入摘要 */
export const buildCompactionText = (rounds: [UserMessage, AssistantMessage][]): string =>
  rounds
    .map(([user, reply], index) => {
      const answer = getReplyText(reply).trim()
      return `第 ${index + 1} 轮\n用户：${user.content.trim() || '（只发送了附件）'}\n助手：${answer}`
    })
    .join('\n\n')
