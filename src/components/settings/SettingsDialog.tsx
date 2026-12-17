import clsx from 'clsx'
import { useRef, useState, type ReactNode } from 'react'
import {
  IconCardOutline16,
  IconDataOutline16,
  IconDownloadOutline16,
  IconLinkOutline16,
  IconLoadingOutline16,
  IconPlayMediaOutline16,
  IconSettingsOutline16,
  IconUploadOutline14,
} from '../base/icons.js'
import {
  BackupError,
  clearHistory,
  exportHistory,
  importHistory,
} from '../../services/chat/backup.js'
import { useIsMobile } from '../../app/viewport.js'
import { useChatStore } from '../../services/chat/store.js'
import { DEFAULT_SYSTEM_PROMPT } from '../../services/chat/prompts.js'
import {
  setLocale,
  setGamepadEnabled,
  setRenderEnabled,
  setRenderFormat,
  setSystemPrompt,
  setThemePreference,
  useSettings,
  type RenderFormat,
  type ThemePreference,
} from '../../services/settings.js'
import { useTranslate, type TranslationKey, type TranslationMessage } from '../../i18n/index.js'
import { Button } from '../base/Button.js'
import { Modal } from '../base/Modal.js'
import { Toggle } from '../base/Toggle.js'
import { Select } from '../base/Select.js'
import { showToast } from '../base/toastState.js'
import { ApiKeyConfirm, ApiKeyField, useApiKeyEditor } from './ApiKeyField.js'
import { AnkiSettings, TtsSettings } from './LanServicesSettings.js'
import { closeSettings, useSettingsDialog, type SettingsSection } from './settingsDialogState.js'
import styles from './Settings.module.css'

/**
 * 设置弹窗：分「通用设置」（主题、语言）、「数据管理」、「TTS 设置」与「Anki 设置」。
 * 桌面端为居中弹窗、左侧导航；移动端为底部弹层、导航横排在内容上方
 */
export const SettingsDialog = () => {
  const open = useSettingsDialog((state) => state.open)
  const historyImport = useHistoryImport()
  return open ? <SettingsContent historyImport={historyImport} /> : null
}

const sections: { value: SettingsSection; label: TranslationKey; icon: ReactNode }[] = [
  {
    value: 'general',
    label: 'settingDialogAsideGeneralOptionLabel',
    icon: <IconSettingsOutline16 />,
  },
  { value: 'data', label: 'settingDialogAsideDataOptionLabel', icon: <IconDataOutline16 /> },
  {
    value: 'tts',
    label: 'settingDialogAsideTtsOptionLabel',
    icon: <IconPlayMediaOutline16 />,
  },
  {
    value: 'anki',
    label: 'settingDialogAsideAnkiOptionLabel',
    icon: <IconCardOutline16 />,
  },
  {
    value: 'about',
    label: 'settingDialogAsideAboutOptionLabel',
    icon: <IconLinkOutline16 />,
  },
]

const SettingsContent = ({
  historyImport,
}: {
  historyImport: ReturnType<typeof useHistoryImport>
}) => {
  const t = useTranslate()
  const isMobile = useIsMobile()
  // 打开时按调用方指定的分组选中，之后在弹窗内切换
  const [section, setSection] = useState(() => useSettingsDialog.getState().section)
  // 切换分组不丢失正在输入的 API Key
  const apiKeyEditor = useApiKeyEditor()
  const historyDelete = useHistoryDelete()
  const replacingHistory = useChatStore((state) => state.importingHistory)
  const historyBusy = historyImport.busy || historyDelete.busy || replacingHistory
  return (
    <>
      <Modal
        title={t('settings')}
        closable
        className={styles.dialog}
        mainClassName={styles.dialogMain}
        onClose={() => {
          if (!historyDelete.busy) {
            historyImport.dismiss()
            closeSettings()
          }
        }}
      >
        <div role="tablist" className={styles.navigation}>
          {sections.map((item) => (
            <button
              key={item.value}
              type="button"
              role="tab"
              aria-selected={section === item.value}
              className={clsx(styles.navItem, section === item.value && styles.navItemActive)}
              onClick={() => setSection(item.value)}
            >
              {item.icon}
              {t(item.label)}
            </button>
          ))}
        </div>
        <div role="tabpanel" className={styles.content}>
          {section === 'general' ? (
            <>
              <ThemeSetting />
              <LocaleSetting />
              <RenderEnabledSetting />
              <RenderFormatSettings />
              <GamepadSetting />
              <SystemPromptSetting />
            </>
          ) : section === 'data' ? (
            <>
              <ApiKeyField editor={apiKeyEditor} />
              <ImportHistory historyImport={historyImport} disabled={historyBusy} />
              <ExportHistory disabled={historyBusy} />
              <SettingCell
                label={t('deleteAllSessions')}
                status={null}
                action={
                  <Button
                    variant="dangerOutlined"
                    size="m"
                    className={styles.cellButton}
                    disabled={historyBusy}
                    onClick={historyDelete.open}
                  >
                    {t('delete')}
                  </Button>
                }
              />
              {isMobile ? <ApiKeyConfirm editor={apiKeyEditor} /> : null}
            </>
          ) : section === 'tts' ? (
            <TtsSettings />
          ) : section === 'anki' ? (
            <AnkiSettings />
          ) : (
            <AboutSettings />
          )}
        </div>
      </Modal>
      {historyImport.file ? <ImportConfirm historyImport={historyImport} /> : null}
      {historyDelete.opened ? <DeleteAllConfirm historyDelete={historyDelete} /> : null}
    </>
  )
}

/** 删除确认保留在设置之上；失败可重试，成功只关闭确认弹窗。 */
const DeleteAllConfirm = ({
  historyDelete,
}: {
  historyDelete: ReturnType<typeof useHistoryDelete>
}) => {
  const t = useTranslate()
  return (
    <Modal
      title={t('deleteAllSessionsModalTitle')}
      className={styles.deleteConfirm}
      onClose={historyDelete.cancel}
      footer={
        <div className={styles.deleteActions} aria-busy={historyDelete.busy}>
          <Button
            variant="outlined"
            autoFocus
            disabled={historyDelete.busy}
            onClick={historyDelete.cancel}
          >
            {t('cancel')}
          </Button>
          <Button
            variant="danger"
            disabled={historyDelete.busy}
            onClick={() => void historyDelete.confirm()}
          >
            {t(historyDelete.busy ? 'historyDeleting' : 'deleteAllSessions')}
          </Button>
        </div>
      }
    >
      {t('deleteAllSessionsModalDescription')}
    </Modal>
  )
}

const useHistoryDelete = () => {
  const [opened, setOpened] = useState(false)
  const [busy, setBusy] = useState(false)
  const deleting = useRef(false)

  const confirm = async () => {
    if (deleting.current) {
      return
    }
    deleting.current = true
    setBusy(true)
    try {
      await clearHistory()
      setOpened(false)
      showToast({ key: 'historyDeleted' })
    } catch {
      showToast({ key: 'historyDeleteFailed', type: 'error' })
    } finally {
      deleting.current = false
      setBusy(false)
    }
  }

  return {
    opened,
    busy,
    open: () => setOpened(true),
    cancel: () => {
      if (!deleting.current) {
        setOpened(false)
      }
    },
    confirm,
  }
}

const LocaleSetting = () => {
  const t = useTranslate()
  const locale = useSettings((state) => state.locale)
  return (
    <SettingCell
      label={t('settingsLocalePreference')}
      status={null}
      action={
        <Select
          ariaLabel={t('settingsLocalePreference')}
          value={locale}
          options={[
            { value: 'zh-CN', label: t('settingsLocaleZhCN'), lang: 'zh-CN' },
            { value: 'en-US', label: t('settingsLocaleEnUS'), lang: 'en' },
          ]}
          onChange={setLocale}
        />
      }
    />
  )
}

/** 可视化渲染：各格式独立开关，仅开启的格式会注入输出规范 */
const RENDER_FORMAT_LABELS: {
  format: RenderFormat
  labelKey:
    | 'renderFormatP5'
    | 'renderFormatD3'
    | 'renderFormatEcharts'
    | 'renderFormatThree'
    | 'renderFormatPaper'
    | 'renderFormatJscad'
    | 'renderFormatMathjs'
    | 'renderFormatMusic'
    | 'renderFormatGeometry'
    | 'renderFormatSvg'
}[] = [
  { format: 'p5', labelKey: 'renderFormatP5' },
  { format: 'd3', labelKey: 'renderFormatD3' },
  { format: 'echarts', labelKey: 'renderFormatEcharts' },
  { format: 'three', labelKey: 'renderFormatThree' },
  { format: 'paper', labelKey: 'renderFormatPaper' },
  { format: 'jscad', labelKey: 'renderFormatJscad' },
  { format: 'mathjs', labelKey: 'renderFormatMathjs' },
  { format: 'abc', labelKey: 'renderFormatMusic' },
  { format: 'jsxgraph', labelKey: 'renderFormatGeometry' },
  { format: 'svg', labelKey: 'renderFormatSvg' },
]

/** 可视化渲染总开关：关闭时六格式行隐藏且不注入规范 */
const RenderEnabledSetting = () => {
  const t = useTranslate()
  const renderEnabled = useSettings((state) => state.renderEnabled)
  return (
    <SettingCell
      label={t('renderEnabledLabel')}
      description={t('renderEnabledDesc')}
      status={null}
      action={
        <Toggle
          checked={renderEnabled}
          onChange={setRenderEnabled}
          ariaLabel={t('renderEnabledLabel')}
        />
      }
    />
  )
}

/** 手柄控制：开启后 D-pad/摇杆移动焦点，A 确认、B 返回 */
const GamepadSetting = () => {
  const t = useTranslate()
  const gamepadEnabled = useSettings((state) => state.gamepadEnabled)
  return (
    <SettingCell
      label={t('gamepadEnabledLabel')}
      description={t('gamepadEnabledDesc')}
      status={null}
      action={
        <Toggle
          checked={gamepadEnabled}
          onChange={setGamepadEnabled}
          ariaLabel={t('gamepadEnabledLabel')}
        />
      }
    />
  )
}

const RenderFormatSettings = () => {
  const t = useTranslate()
  const renderEnabled = useSettings((state) => state.renderEnabled)
  const renderFormats = useSettings((state) => state.renderFormats)
  if (!renderEnabled) {
    return null
  }
  return (
    <>
      {RENDER_FORMAT_LABELS.map(({ format, labelKey }) => (
        <SettingCell
          key={format}
          className={styles.subCell}
          label={t(labelKey)}
          status={null}
          action={
            <Toggle
              checked={renderFormats[format]}
              onChange={(checked) => setRenderFormat(format, checked)}
              ariaLabel={t(labelKey)}
            />
          }
        />
      ))}
    </>
  )
}

/** 系统提示词：textarea 编辑，失焦保存；空内容或与默认相同视为使用默认 */
const SystemPromptSetting = () => {
  const t = useTranslate()
  const saved = useSettings((state) => state.systemPrompt)
  const [draft, setDraft] = useState(saved ?? DEFAULT_SYSTEM_PROMPT)
  const [savedAt, setSavedAt] = useState(0)

  const commit = () => {
    const value = draft.trim()
    setSystemPrompt(!value || value === DEFAULT_SYSTEM_PROMPT.trim() ? null : draft)
    setSavedAt(Date.now())
  }
  const reset = () => {
    setDraft(DEFAULT_SYSTEM_PROMPT)
    setSystemPrompt(null)
    setSavedAt(Date.now())
  }

  return (
    <div className={clsx(styles.cell, styles.row, styles.systemPrompt)}>
      <div className={styles.text}>
        <div className={styles.label}>{t('systemPromptLabel')}</div>
      </div>
      <textarea
        className={styles.systemPromptInput}
        aria-label={t('systemPromptLabel')}
        rows={10}
        spellCheck={false}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
      />
      <div className={styles.systemPromptActions}>
        <div className={styles.description}>
          {savedAt ? t('systemPromptSaved') : t('systemPromptDescription')}
        </div>
        <Button variant="outlined" size="m" onClick={reset}>
          {t('systemPromptReset')}
        </Button>
      </div>
    </div>
  )
}

/** 覆盖导入的二次确认，叠在设置弹窗上 */
const ImportConfirm = ({
  historyImport,
}: {
  historyImport: ReturnType<typeof useHistoryImport>
}) => {
  const t = useTranslate()
  return (
    <Modal
      title={t('historyImportConfirmTitle')}
      className={styles.importConfirm}
      onClose={historyImport.cancel}
      footer={
        <>
          <Button variant="outlined" size="m" autoFocus onClick={historyImport.cancel}>
            {t('cancel')}
          </Button>
          <Button variant="dangerOutlined" size="m" onClick={() => void historyImport.confirm()}>
            {t('historyImportConfirm')}
          </Button>
        </>
      }
    >
      <div className={styles.importConfirmText}>{t('historyImportConfirmDescription')}</div>
    </Modal>
  )
}

const themeOptions: { value: ThemePreference; label: TranslationKey }[] = [
  { value: 'light', label: 'avatarMenuSettingsDialogThemeSelectLightOption' },
  { value: 'dark', label: 'avatarMenuSettingsDialogThemeSelectDarkOption' },
  { value: 'system', label: 'avatarMenuSettingsDialogThemeSelectSystemOption' },
]

/** 主题项：浅色 / 深色 / 跟随系统下拉选择，与其他设置项形式一致 */
const ThemeSetting = () => {
  const t = useTranslate()
  const themePreference = useSettings((state) => state.themePreference)
  return (
    <SettingCell
      label={t('avatarMenuSettingsDialogThemeItemLabel')}
      status={null}
      action={
        <Select
          ariaLabel={t('avatarMenuSettingsDialogThemeItemLabel')}
          value={themePreference}
          options={themeOptions.map(({ value, label }) => ({ value, label: t(label) }))}
          onChange={setThemePreference}
        />
      }
    />
  )
}

/** `reason` 为失败原因的文案 key，展示时按当前语言翻译后填入 `message` 参数。 */
type Status = (TranslationMessage & { error?: boolean; reason?: TranslationKey }) | null

/** 导出失败附带原因：预期的错误用对应文案作原因，其他错误用错误信息。 */
const errorStatus = (key: TranslationKey, error: unknown): Status => ({
  key,
  ...(error instanceof BackupError
    ? { reason: error.key }
    : { params: { message: error instanceof Error ? error.message : String(error) } }),
  error: true,
})

const SettingCell = ({
  label,
  description,
  status,
  action,
  className,
}: {
  label: string
  description?: string
  status: Status
  action: ReactNode
  className?: string
}) => {
  const t = useTranslate()
  return (
    <div className={clsx(styles.cell, styles.row, className)}>
      <div className={styles.text}>
        <div className={styles.label}>{label}</div>
        {status || description ? (
          <div className={clsx(styles.description, status?.error && styles.error)}>
            {status
              ? t(status.key, status.reason ? { message: t(status.reason) } : status.params)
              : description}
          </div>
        ) : null}
      </div>
      {action}
    </div>
  )
}

/** 关于项目：项目网址、仓库、上游仓库、作者、许可证与版本等 */
const AboutSettings = () => {
  const t = useTranslate()
  const links: { label: TranslationKey; url: string; text: string }[] = [
    { label: 'aboutWebsite', url: 'https://fantasyzeroxyz.github.io/chat-demo/', text: 'AI-Anki-chat' },
    {
      label: 'aboutRepository',
      url: 'https://github.com/FantasyzeroXYZ/chat-demo',
      text: 'FantasyzeroXYZ/chat-demo',
    },
    {
      label: 'aboutUpstream',
      url: 'https://github.com/deepseek-ai/chat-demo',
      text: 'deepseek-ai/chat-demo',
    },
    { label: 'aboutAuthor', url: 'https://github.com/FantasyzeroXYZ', text: 'FantasyzeroXYZ' },
  ]
  return (
    <>
      <div className={styles.aboutTitle}>{t('aboutTitle')}</div>
      <div className={styles.description}>{t('aboutDescription')}</div>
      {links.map((link) => (
        <SettingCell
          key={link.label}
          label={t(link.label)}
          status={null}
          action={
            <a
              className={styles.aboutLink}
              href={link.url}
              target="_blank"
              rel="noreferrer"
              title={link.url}
            >
              {link.text}
            </a>
          }
        />
      ))}
      <SettingCell
        label={t('aboutLicense')}
        status={null}
        action={
          <a
            className={styles.aboutLink}
            href="https://opensource.org/license/mit"
            target="_blank"
            rel="noreferrer"
          >
            MIT
          </a>
        }
      />
      <SettingCell label={t('aboutVersion')} status={null} action={<span>{__APP_VERSION__}</span>} />
    </>
  )
}

/** 选文件后先提示覆盖；确认后才检查文件并执行导入，任何错误都提示导入失败。 */
const useHistoryImport = () => {
  const [file, setFile] = useState<File | null>(null)
  const [progress, setProgress] = useState<{ processed: number; total?: number } | null>(null)
  const [status, setStatus] = useState<Status>(null)
  const importing = useRef(false)

  const confirm = async () => {
    if (!file || importing.current) {
      return
    }
    importing.current = true
    setFile(null)
    setProgress({ processed: 0 })
    setStatus(null)
    try {
      const count = await importHistory(file, (processed, total) =>
        setProgress({ processed, total })
      )
      setStatus({ key: count === 1 ? 'historyImportedOne' : 'historyImported', params: { count } })
    } catch {
      setStatus({ key: 'historyImportFailed', error: true })
    } finally {
      importing.current = false
      setProgress(null)
    }
  }

  return {
    file,
    busy: progress !== null,
    progress,
    status,
    select: setFile,
    cancel: () => setFile(null),
    dismiss: () => {
      setFile(null)
      setStatus(null)
    },
    confirm,
  }
}

/** 导入 = 覆盖：用选中文件替换本地全部会话与附件。 */
const ImportHistory = ({
  historyImport,
  disabled,
}: {
  historyImport: ReturnType<typeof useHistoryImport>
  disabled: boolean
}) => {
  const t = useTranslate()
  const inputRef = useRef<HTMLInputElement>(null)
  const { progress } = historyImport

  return (
    <SettingCell
      className={progress ? styles.importing : undefined}
      label={t('historyImport')}
      description={t('historyImportDescription')}
      status={historyImport.status}
      action={
        <>
          <Button
            variant="outlined"
            size="m"
            className={clsx(styles.cellButton, styles.uploadButton)}
            aria-busy={historyImport.busy}
            aria-label={historyImport.busy ? t('historyImport') : undefined}
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
          >
            {progress ? (
              <IconLoadingOutline16 />
            ) : (
              <>
                <IconUploadOutline14 />
                {t('upload')}
              </>
            )}
          </Button>
          <input
            ref={inputRef}
            type="file"
            accept=".zip,application/zip,application/x-zip-compressed"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) {
                historyImport.select(file)
              }
            }}
          />
          {progress?.total !== undefined && (
            <div className={styles.importProgress}>
              <div
                className={styles.importTrack}
                role="progressbar"
                aria-label={t('historyImport')}
                aria-valuemin={0}
                aria-valuemax={progress.total}
                aria-valuenow={progress.processed}
              >
                <span
                  style={{
                    width: `${progress.total ? (progress.processed / progress.total) * 100 : 0}%`,
                  }}
                />
              </div>
              <span>
                {progress.processed} / {progress.total}
              </span>
            </div>
          )}
        </>
      }
    />
  )
}

/** 将全部会话及图片导出为 ZIP 文件并下载 */
const ExportHistory = ({ disabled }: { disabled: boolean }) => {
  const t = useTranslate()
  const empty = useChatStore((state) => state.sessions.length === 0)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<Status>(null)

  const onExport = async () => {
    setBusy(true)
    setStatus(null)
    try {
      const { name, blob } = await exportHistory()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = name
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
    } catch (error) {
      setStatus(errorStatus('historyExportFailed', error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <SettingCell
      label={t('exportAllLabel')}
      description={t('historyExportDescription')}
      status={status}
      action={
        <Button
          variant="outlined"
          size="m"
          className={styles.cellButton}
          disabled={disabled || busy || empty}
          onClick={() => void onExport()}
        >
          <IconDownloadOutline16 />
          {t('exportAllDownload')}
        </Button>
      }
    />
  )
}
