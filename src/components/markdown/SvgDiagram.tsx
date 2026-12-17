import { memo, useEffect, useMemo, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'

/**
 * 从 SVG 代码里取 <title> 作为下载文件名。AI 生成时按提示词在根节点下写 <title>名称</title>，
 * 名称随代码保存，下载时直接复用。清洗成安全文件名：去路径/控制字符、去首尾空白与点、限长。
 */
export const svgDownloadName = (code: string): string => {
  const match = /<\btitle\b[^>]*>([\s\S]*?)<\/\btitle\b>/i.exec(code)
  const raw = match?.[1]
    ?.replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .trim()
  const safe = [...(raw ?? '')]
    .filter((char) => !'[\\/:*?"<>|'.includes(char) && char.charCodeAt(0) >= 32)
    .join('')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 80)
    .trim()
  return safe || 'image'
}

/**
 * SVG 声明式标记的父页预览：不需要沙箱 iframe。
 * 用 blob URL 交给 <img> 渲染（浏览器原生 SVG 渲染，不执行脚本）。
 * 下载按钮在代码块标题栏，与其它操作按钮同规格。
 */
export const SvgDiagram = memo(function SvgDiagram({
  code,
  loading = false,
}: {
  code: string
  loading?: boolean
}) {
  const t = useTranslate()
  const [url, setUrl] = useState<string | null>(null)

  // 校验：必须含 <svg 根元素，避免把普通代码当图片渲染
  const invalid = useMemo(() => !/<\s*svg[\s>]/i.test(code), [code])

  useEffect(() => {
    if (loading || invalid || !code.trim()) {
      setUrl(null)
      return
    }
    const blobUrl = URL.createObjectURL(new Blob([code], { type: 'image/svg+xml;charset=utf-8' }))
    setUrl(blobUrl)
    return () => URL.revokeObjectURL(blobUrl)
  }, [code, invalid, loading])

  if (loading || !code.trim()) {
    return (
      <div className="md-mermaid-status" role="status">
        {t('renderLoading')}
      </div>
    )
  }
  if (invalid) {
    return (
      <div className="md-mermaid-status md-render-error" role="status">
        {t('svgInvalid')}
      </div>
    )
  }

  return (
    <div className="md-svg-preview">
      <img className="md-svg-image" src={url ?? undefined} alt={t('renderTabSvg')} />
    </div>
  )
})
