import { memo, useEffect, useMemo, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { showToast } from '../base/toastState.js'

/**
 * SVG 声明式标记的父页预览：不需要沙箱 iframe。
 * 用 blob URL 交给 <img> 渲染（浏览器原生 SVG 渲染，不执行脚本），并提供下载为 .svg。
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
      <button
        type="button"
        className="md-svg-download"
        onClick={async () => {
          if (!url) {
            return
          }
          try {
            const response = await fetch(url)
            const blob = await response.blob()
            const downloadUrl = URL.createObjectURL(blob)
            const link = document.createElement('a')
            link.href = downloadUrl
            link.download = 'image.svg'
            link.click()
            URL.revokeObjectURL(downloadUrl)
          } catch {
            showToast({ key: 'svgDownloadFailed' })
          }
        }}
      >
        {t('svgDownload')}
      </button>
    </div>
  )
})
