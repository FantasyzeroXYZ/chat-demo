/**
 * 可渲染代码块的预览名称：AI 在代码块语言标签后附一个简短名称，例如
 * ` ```mermaid 登录流程` 或 ` ```svg 渐变卡片`。名称随代码块保存、所有格式通用
 * （echarts 纯 JSON、abc 记谱等无法内嵌注释/title，故统一走 info string）。
 * 下载文件以此命名；无名称时回退到调用方给的 fallback。
 */

/** 从代码块 info string 拆出语言 token 与预览名称 */
export const splitInfoString = (infostring: string): { lang: string; name: string } => {
  const trimmed = infostring.trim()
  const match = /^(\S+)\s+([\s\S]+)$/.exec(trimmed)
  if (!match) {
    return { lang: trimmed, name: '' }
  }
  return { lang: match[1], name: safeFileName(match[2]) }
}

/** 清洗成安全文件名（不含路径分隔符/控制字符，去首尾点与空白，限长 80） */
export const safeFileName = (raw: string): string =>
  [...raw]
    .filter((char) => !'[\\/:*?"<>|'.includes(char) && char.charCodeAt(0) >= 32)
    .join('')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 80)
    .trim()

/** 下载文件名：预览名称 + 扩展名，名称为空时用 fallback */
export const namedDownload = (name: string, fallback: string, extension: string): string => {
  const base = safeFileName(name) || safeFileName(fallback) || 'render'
  return `${base}.${extension}`
}
