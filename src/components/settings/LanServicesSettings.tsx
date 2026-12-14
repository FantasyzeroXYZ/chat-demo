import clsx from 'clsx'
import { useRef, useState, type ReactNode } from 'react'
import { useTranslate, type TranslationKey, type TranslationParams } from '../../i18n/index.js'
import {
  ankiDeckNames,
  ankiModelFieldNames,
  ankiModelNames,
  ankiVersion,
} from '../../services/anki.js'
import { synthesize, TTS_SAMPLE_RATE } from '../../services/api/speech.js'
import { CARD_SLOTS, type CardSlot } from '../../services/cardRules.js'
import { wavFromPcm } from '../../services/cardMedia.js'
import { LanServiceError, lanErrorDetail } from '../../services/lan.js'
import {
  fetchMultiTtsVoices,
  multiTtsForwardUrl,
  type MultiTtsVoice,
} from '../../services/multiTts.js'
import { setLan, setTtsVoice, useSettings, type LanSettings } from '../../services/settings.js'
import { Button } from '../base/Button.js'
import { IconButton } from '../base/IconButton.js'
import { Select, type SelectOption } from '../base/Select.js'
import { Toggle } from '../base/Toggle.js'
import { IconCloseOutline16 } from '../base/icons.js'
import styles from './Settings.module.css'

type Status = { key: TranslationKey; params?: TranslationParams; error?: boolean }

const SettingRow = ({
  label,
  children,
  className,
  aside,
}: {
  label: string
  children: ReactNode
  className?: string
  /** 与标题同行显示在右侧的附加内容（如连接状态小字） */
  aside?: ReactNode
}) => (
  <div className={clsx(styles.cell, styles.row, styles.lanCell, className)}>
    <div className={styles.titleRow}>
      <div className={styles.text}>
        <div className={styles.label}>{label}</div>
      </div>
      {aside}
    </div>
    {children}
  </div>
)

const StatusLine = ({ status }: { status: Status | null }) => {
  const t = useTranslate()
  return status ? (
    <div className={clsx(styles.lanStatus, status.error && styles.lanError)}>
      {t(status.key, status.params)}
    </div>
  ) : null
}

/** 测试连接前下拉里保留当前值，避免未连接时显示空白 */
const withCurrent = (values: string[], current: string) =>
  current && !values.includes(current) ? [current, ...values] : values

const toOptions = (values: string[]) => values.map((value) => ({ value, label: value }))

/** 可选字段映射的下拉：第一项为「不使用」（空值），已配置的字段即使模型里没有也保留显示 */
const fieldOptions = (
  fields: string[],
  current: string,
  t: (key: 'lanFieldNone') => string
): SelectOption<string>[] => [
  { value: '', label: t('lanFieldNone') },
  ...toOptions(withCurrent(fields, current)),
]

/** 文本输入只改本地草稿，失焦才写全局设置，避免每敲一个键都触发全量重渲染 */
const useLanDraft = () => {
  const [draft, setDraft] = useState<LanSettings>(() => ({ ...useSettings.getState().lan }))
  const edit = (value: Partial<LanSettings>) => setDraft((prev) => ({ ...prev, ...value }))
  const commit = () => setLan({ ...draft })
  /** 下拉与测试后的自动回填需要立即写入设置 */
  const patch = (value: Partial<LanSettings>) => {
    setDraft((prev) => ({ ...prev, ...value }))
    setLan(value)
  }
  return { draft, edit, commit, patch }
}

/** TTS 设置：朗读引擎选择与 MultiTTS 连接参数 */
export const TtsSettings = () => {
  const t = useTranslate()
  const { draft, edit, commit, patch } = useLanDraft()
  const [voices, setVoices] = useState<MultiTtsVoice[]>([])
  const [ttsStatus, setTtsStatus] = useState<Status | null>(null)
  const [ttsBusy, setTtsBusy] = useState(false)
  const ttsSeq = useRef(0)
  const testAudioRef = useRef<HTMLAudioElement | null>(null)
  const [testPlaying, setTestPlaying] = useState(false)
  const [testText, setTestText] = useState('')

  /** 试听：按当前引擎合成测试文本并播放，播放中再点一次为停止 */
  const toggleTest = () => {
    if (testAudioRef.current) {
      testAudioRef.current.pause()
      testAudioRef.current = null
      setTestPlaying(false)
      return
    }
    const text = testText.trim()
    if (!text) {
      return
    }
    commit()
    setTestPlaying(true)
    void (async () => {
      try {
        const latest = useSettings.getState()
        if (latest.lan.ttsProvider === 'multitts') {
          // 媒体标签直连 /forward，绕开 MultiTTS 转发服务缺少的 CORS 头
          const url = multiTtsForwardUrl(
            text,
            { host: latest.lan.multiTtsHost, port: latest.lan.multiTtsPort },
            { voice: latest.lan.multiTtsVoice || undefined, volume: latest.lan.multiTtsVolume }
          )
          const audio = new Audio(url)
          testAudioRef.current = audio
          audio.onended = () => {
            testAudioRef.current = null
            setTestPlaying(false)
          }
          audio.onerror = () => {
            testAudioRef.current = null
            setTestPlaying(false)
            setTtsStatus({
              key: 'lanFailed',
              params: { message: lanErrorDetail(new LanServiceError('audio playback failed')) },
              error: true,
            })
          }
          await audio.play()
          return
        }
        const stream = await synthesize(
          latest.apiKey ?? '',
          text,
          latest.ttsVoice,
          AbortSignal.timeout(60_000)
        )
        const reader = stream.getReader()
        const chunks: Uint8Array[] = []
        for (;;) {
          const { done, value } = await reader.read()
          if (done) {
            break
          }
          chunks.push(value)
        }
        const pcm = new Uint8Array(chunks.reduce((sum, part) => sum + part.length, 0))
        let offset = 0
        for (const part of chunks) {
          pcm.set(part, offset)
          offset += part.length
        }
        const blob = wavFromPcm(pcm, TTS_SAMPLE_RATE)
        const url = URL.createObjectURL(blob)
        const audio = new Audio(url)
        testAudioRef.current = audio
        audio.onended = () => {
          testAudioRef.current = null
          setTestPlaying(false)
          URL.revokeObjectURL(url)
        }
        await audio.play()
      } catch (error) {
        testAudioRef.current = null
        setTestPlaying(false)
        setTtsStatus({ key: 'lanFailed', params: { message: lanErrorDetail(error) }, error: true })
      }
    })()
  }

  const loadVoices = async () => {
    commit()
    const latest = useSettings.getState().lan
    const target = { host: latest.multiTtsHost, port: latest.multiTtsPort }
    const seq = ++ttsSeq.current
    setTtsBusy(true)
    setTtsStatus(null)
    try {
      const list = await fetchMultiTtsVoices(target)
      if (seq !== ttsSeq.current) {
        return
      }
      setVoices(list)
      if (list.length > 0 && !list.some((voice) => voice.id === latest.multiTtsVoice)) {
        patch({ multiTtsVoice: list[0].id })
      }
      setTtsStatus({ key: 'lanTtsOk', params: { count: list.length } })
    } catch (error) {
      if (seq !== ttsSeq.current) {
        return
      }
      setTtsStatus({ key: 'lanFailed', params: { message: lanErrorDetail(error) }, error: true })
    } finally {
      if (seq === ttsSeq.current) {
        setTtsBusy(false)
      }
    }
  }

  const providerOptions: SelectOption<'deepseek' | 'multitts'>[] = [
    { value: 'deepseek', label: t('lanTtsProviderDeepseek') },
    { value: 'multitts', label: t('lanTtsProviderMultiTts') },
  ]
  const ttsVoice = useSettings((state) => state.ttsVoice)
  // 引擎下拉：未显式选择时跟随当前发音人所属引擎
  const catalogs = [...new Set(voices.map((voice) => voice.catalog).filter(Boolean))] as string[]
  const currentCatalog = draft.multiTtsCatalog
    ? draft.multiTtsCatalog
    : (voices.find((voice) => voice.id === draft.multiTtsVoice)?.catalog ?? '')
  const catalogVoices = currentCatalog
    ? voices.filter((voice) => voice.catalog === currentCatalog)
    : voices

  return (
    <>
      <SettingRow label={t('lanTtsProvider')}>
        <Select
          ariaLabel={t('lanTtsProvider')}
          value={draft.ttsProvider}
          options={providerOptions}
          onChange={(value) => patch({ ttsProvider: value })}
        />
      </SettingRow>
      <SettingRow label={t('lanAutoTts')}>
        <Toggle
          checked={draft.autoTts}
          onChange={(checked) => patch({ autoTts: checked })}
          ariaLabel={t('lanAutoTts')}
        />
      </SettingRow>
      <SettingRow label={t('ttsTestLabel')}>
        <div className={styles.lanInputs}>
          <div className={clsx(styles.apiKeyInput, styles.lanHost)}>
            <input
              aria-label={t('ttsTestLabel')}
              placeholder={t('ttsTestPlaceholder')}
              value={testText}
              onChange={(event) => setTestText(event.target.value)}
            />
          </div>
          <Button
            variant="outlined"
            size="m"
            disabled={!testText.trim() && !testPlaying}
            onClick={toggleTest}
          >
            {testPlaying ? t('ttsStop') : t('ttsPlay')}
          </Button>
        </div>
      </SettingRow>

      {draft.ttsProvider === 'deepseek' ? (
        <SettingRow label={t('settingsTtsVoice')}>
          <Select
            ariaLabel={t('settingsTtsVoice')}
            value={ttsVoice}
            options={[
              { value: 'stella', label: t('settingsTtsVoiceStella') },
              { value: 'tide', label: t('settingsTtsVoiceTide') },
            ]}
            onChange={setTtsVoice}
          />
        </SettingRow>
      ) : (
        <>
          <SettingRow label={t('lanStreamTts')}>
            <Toggle
              checked={draft.streamTts}
              onChange={(checked) => patch({ streamTts: checked })}
              ariaLabel={t('lanStreamTts')}
            />
          </SettingRow>

          <div className={styles.lanGroup}>{t('lanMultiTtsTitle')}</div>
          <div className={styles.ruleHint}>{t('lanCorsMultiTtsHint')}</div>
          <SettingRow label={t('lanAddress')} className={styles.stackCell}>
            <div className={styles.lanInputs}>
              <div className={clsx(styles.apiKeyInput, styles.lanHost)}>
                <input
                  aria-label={t('lanHost')}
                  value={draft.multiTtsHost}
                  placeholder="127.0.0.1"
                  onChange={(event) => edit({ multiTtsHost: event.target.value })}
                  onBlur={commit}
                />
              </div>
              <div className={clsx(styles.apiKeyInput, styles.lanPort)}>
                <input
                  aria-label={t('lanPort')}
                  value={draft.multiTtsPort}
                  placeholder="8774"
                  inputMode="numeric"
                  onChange={(event) => edit({ multiTtsPort: event.target.value })}
                  onBlur={commit}
                />
              </div>
              <Button
                variant="outlined"
                size="m"
                disabled={ttsBusy}
                onClick={() => void loadVoices()}
              >
                {t('lanTest')}
              </Button>
            </div>
          </SettingRow>
          <SettingRow label={t('lanVoice')} className={styles.stackCell}>
            <div className={styles.lanInputs}>
              <Select
                ariaLabel={t('lanEngine')}
                className={styles.voiceSelect}
                value={currentCatalog}
                placeholder={t('lanEngine')}
                options={catalogs.map((catalog) => ({ value: catalog, label: catalog }))}
                onChange={(value) => {
                  const nextVoice = voices.find((voice) => voice.catalog === value)?.id ?? ''
                  patch({ multiTtsCatalog: value, multiTtsVoice: nextVoice })
                }}
              />
              {catalogVoices.length > 0 ? (
                <Select
                  ariaLabel={t('lanVoice')}
                  className={styles.voiceSelect}
                  value={draft.multiTtsVoice}
                  placeholder={t('lanVoicePlaceholder')}
                  options={catalogVoices.map((voice) => ({ value: voice.id, label: voice.name }))}
                  onChange={(value) => patch({ multiTtsVoice: value })}
                />
              ) : (
                <input
                  aria-label={t('lanVoice')}
                  className={clsx(styles.apiKeyInput, styles.voiceSelect)}
                  value={draft.multiTtsVoice}
                  placeholder={t('lanVoiceManualPlaceholder')}
                  onChange={(event) => edit({ multiTtsVoice: event.target.value })}
                  onBlur={commit}
                />
              )}
              <Button
                variant="outlined"
                size="m"
                disabled={ttsBusy}
                onClick={() => void loadVoices()}
              >
                {t('lanRefresh')}
              </Button>
            </div>
          </SettingRow>
          <SettingRow label={t('lanVolume')}>
            <div className={clsx(styles.apiKeyInput, styles.lanPort)}>
              <input
                aria-label={t('lanVolume')}
                type="number"
                min={0}
                max={100}
                value={draft.multiTtsVolume}
                onChange={(event) => edit({ multiTtsVolume: Number(event.target.value) })}
                onBlur={commit}
              />
            </div>
          </SettingRow>
          <StatusLine status={ttsStatus} />
        </>
      )}
    </>
  )
}

/** Anki 设置：AnkiConnect 连接参数与卡片字段映射 */
export const AnkiSettings = () => {
  const t = useTranslate()
  const { draft, edit, commit, patch } = useLanDraft()
  const [decks, setDecks] = useState<string[]>([])
  const [models, setModels] = useState<string[]>([])
  const [fields, setFields] = useState<string[]>([])
  const [ankiStatus, setAnkiStatus] = useState<Status | null>(null)
  const [ankiBusy, setAnkiBusy] = useState(false)
  const ankiSeq = useRef(0)
  const fieldsSeq = useRef(0)

  const connectAnki = async () => {
    commit()
    const latest = useSettings.getState().lan
    const target = { host: latest.ankiHost, port: latest.ankiPort }
    const seq = ++ankiSeq.current
    setAnkiBusy(true)
    setAnkiStatus(null)
    try {
      const version = await ankiVersion(target)
      const [deckNames, modelNames] = await Promise.all([
        ankiDeckNames(target),
        ankiModelNames(target),
      ])
      if (seq !== ankiSeq.current) {
        return
      }
      setDecks(deckNames)
      setModels(modelNames)
      const model = modelNames.includes(latest.ankiModel) ? latest.ankiModel : modelNames[0]
      // 部分 AnkiConnect 兼容实现不支持 modelFieldNames，不能让它把整次连接判为失败
      let modelFields: string[] = []
      if (model) {
        try {
          const result = await ankiModelFieldNames(target, model)
          modelFields = Array.isArray(result) ? result : []
        } catch {
          modelFields = []
        }
      }
      if (seq !== ankiSeq.current) {
        return
      }
      setFields(modelFields)
      const nextDeck = deckNames.includes(latest.ankiDeck)
        ? latest.ankiDeck
        : (deckNames[0] ?? latest.ankiDeck)
      const nextModel = model ?? latest.ankiModel
      if (nextDeck !== latest.ankiDeck || nextModel !== latest.ankiModel) {
        patch({ ankiDeck: nextDeck, ankiModel: nextModel })
      }
      setAnkiStatus({ key: 'lanAnkiOk', params: { version: version ?? '-' } })
    } catch (error) {
      if (seq !== ankiSeq.current) {
        return
      }
      setAnkiStatus({ key: 'lanFailed', params: { message: lanErrorDetail(error) }, error: true })
    } finally {
      if (seq === ankiSeq.current) {
        setAnkiBusy(false)
      }
    }
  }

  const loadFields = (model: string) => {
    const seq = ++fieldsSeq.current
    const target = { host: draft.ankiHost, port: draft.ankiPort }
    void ankiModelFieldNames(target, model)
      .then((result) => {
        if (seq === fieldsSeq.current) {
          setFields(Array.isArray(result) ? result : [])
        }
      })
      .catch(() => {
        if (seq === fieldsSeq.current) {
          setFields([])
        }
      })
  }

  return (
    <>
      <div className={styles.ruleHint}>{t('lanCorsAnkiHint')}</div>
      <SettingRow
        label={t('lanAnkiTitle')}
        className={styles.stackCell}
        aside={<StatusLine status={ankiStatus} />}
      >
        <div className={styles.lanInputs}>
          <div className={clsx(styles.apiKeyInput, styles.lanHost)}>
            <input
              aria-label={t('lanHost')}
              value={draft.ankiHost}
              placeholder="127.0.0.1"
              onChange={(event) => edit({ ankiHost: event.target.value })}
              onBlur={commit}
            />
          </div>
          <div className={clsx(styles.apiKeyInput, styles.lanPort)}>
            <input
              aria-label={t('lanPort')}
              value={draft.ankiPort}
              placeholder="8765"
              inputMode="numeric"
              onChange={(event) => edit({ ankiPort: event.target.value })}
              onBlur={commit}
            />
          </div>
          <Button
            variant="outlined"
            size="m"
            disabled={ankiBusy}
            onClick={() => void connectAnki()}
          >
            {t('lanTest')}
          </Button>
        </div>
      </SettingRow>
      {/* 牌组与笔记类型各占一半、标题与下拉同行，之后才是字段映射 */}
      <div className={styles.pairRow}>
        <SettingRow label={t('lanDeck')}>
          <Select
            ariaLabel={t('lanDeck')}
            value={draft.ankiDeck}
            placeholder={t('lanDeck')}
            options={toOptions(withCurrent(decks, draft.ankiDeck))}
            onChange={(value) => patch({ ankiDeck: value })}
          />
        </SettingRow>
        <SettingRow label={t('lanModel')}>
          <Select
            ariaLabel={t('lanModel')}
            value={draft.ankiModel}
            placeholder={t('lanModel')}
            options={toOptions(withCurrent(models, draft.ankiModel))}
            onChange={(value) => {
              patch({ ankiModel: value })
              loadFields(value)
            }}
          />
        </SettingRow>
      </div>
      <SettingRow label={t('lanFrontField')}>
        <Select
          ariaLabel={t('lanFrontField')}
          value={draft.ankiFrontField}
          placeholder={t('lanFrontField')}
          options={toOptions(withCurrent(fields, draft.ankiFrontField))}
          onChange={(value) => patch({ ankiFrontField: value })}
        />
      </SettingRow>
      <SettingRow label={t('lanBackField')}>
        <Select
          ariaLabel={t('lanBackField')}
          value={draft.ankiBackField}
          placeholder={t('lanBackField')}
          options={toOptions(withCurrent(fields, draft.ankiBackField))}
          onChange={(value) => patch({ ankiBackField: value })}
        />
      </SettingRow>
      <SettingRow label={t('lanAudioField')}>
        <Select
          ariaLabel={t('lanAudioField')}
          value={draft.ankiAudioField}
          placeholder={t('lanFieldNone')}
          options={fieldOptions(fields, draft.ankiAudioField, t)}
          onChange={(value) => patch({ ankiAudioField: value })}
        />
      </SettingRow>
      <SettingRow label={t('lanImageField')}>
        <Select
          ariaLabel={t('lanImageField')}
          value={draft.ankiImageField}
          placeholder={t('lanFieldNone')}
          options={fieldOptions(fields, draft.ankiImageField, t)}
          onChange={(value) => patch({ ankiImageField: value })}
        />
      </SettingRow>
      <SettingRow label={t('lanVideoField')}>
        <Select
          ariaLabel={t('lanVideoField')}
          value={draft.ankiVideoField}
          placeholder={t('lanFieldNone')}
          options={fieldOptions(fields, draft.ankiVideoField, t)}
          onChange={(value) => patch({ ankiVideoField: value })}
        />
      </SettingRow>
      <SettingRow label={t('lanSourceField')}>
        <Select
          ariaLabel={t('lanSourceField')}
          value={draft.ankiSourceField}
          placeholder={t('lanFieldNone')}
          options={fieldOptions(fields, draft.ankiSourceField, t)}
          onChange={(value) => patch({ ankiSourceField: value })}
        />
      </SettingRow>
      <SettingRow label={t('lanNoteField')}>
        <Select
          ariaLabel={t('lanNoteField')}
          value={draft.ankiNoteField}
          placeholder={t('lanFieldNone')}
          options={fieldOptions(fields, draft.ankiNoteField, t)}
          onChange={(value) => patch({ ankiNoteField: value })}
        />
      </SettingRow>
      <SettingRow label={t('lanTags')}>
        <div className={clsx(styles.apiKeyInput, styles.lanTags)}>
          <input
            aria-label={t('lanTags')}
            value={draft.ankiTags}
            onChange={(event) => edit({ ankiTags: event.target.value })}
            onBlur={commit}
          />
        </div>
      </SettingRow>
      {/* 字段提取规则：字段下拉取自已连接的模型字段（另含保留名 Tags），正则手动填写 */}
      <SettingRow label={t('ankiRulesLabel')} className={styles.stackCell}>
        <div className={styles.ruleList}>
          {draft.ankiRules.map((rule, index) => (
            <div key={index} className={styles.ruleRow}>
              <Select
                ariaLabel={t('ankiRuleField')}
                value={rule.slot}
                placeholder={t('ankiRuleField')}
                options={CARD_SLOTS.map((slot) => ({
                  value: slot,
                  label: t(`cardSlot${slot[0].toUpperCase()}${slot.slice(1)}` as TranslationKey),
                }))}
                onChange={(value) => {
                  const next = [...draft.ankiRules]
                  next[index] = { ...rule, slot: value as CardSlot }
                  patch({ ankiRules: next })
                }}
              />
              <div className={styles.rulePattern}>
                <input
                  aria-label={t('ankiRulePattern')}
                  value={rule.pattern}
                  placeholder="(.+)"
                  spellCheck={false}
                  onChange={(event) => {
                    const next = [...draft.ankiRules]
                    next[index] = { ...rule, pattern: event.target.value }
                    edit({ ankiRules: next })
                  }}
                  onBlur={commit}
                />
              </div>
              <IconButton
                className={styles.ruleRemove}
                icon={<IconCloseOutline16 />}
                tooltip={t('ankiRuleRemove')}
                onClick={() => {
                  patch({ ankiRules: draft.ankiRules.filter((_, i) => i !== index) })
                }}
              />
            </div>
          ))}
          <Button
            variant="outlined"
            size="m"
            onClick={() =>
              patch({ ankiRules: [...draft.ankiRules, { slot: 'front', pattern: '' }] })
            }
          >
            {t('ankiRuleAdd')}
          </Button>
          <div className={clsx(styles.lanStatus, styles.ruleHint)}>{t('ankiRulesHint')}</div>
        </div>
      </SettingRow>
      {/* 制卡方式：点制卡按钮按优先方式尝试，未命中自动落到下一个开启的方式 */}
      <SettingRow label={t('ankiStrategyRules')}>
        <Toggle
          checked={draft.ankiUseRules}
          onChange={(checked) => patch({ ankiUseRules: checked })}
          ariaLabel={t('ankiStrategyRules')}
        />
      </SettingRow>
      <SettingRow label={t('ankiStrategyAiFormat')}>
        <Toggle
          checked={draft.ankiUseAiFormat}
          onChange={(checked) => patch({ ankiUseAiFormat: checked })}
          ariaLabel={t('ankiStrategyAiFormat')}
        />
      </SettingRow>
      <SettingRow label={t('ankiStrategyAiDirect')}>
        <Toggle
          checked={draft.ankiUseAiDirect}
          onChange={(checked) => patch({ ankiUseAiDirect: checked })}
          ariaLabel={t('ankiStrategyAiDirect')}
        />
      </SettingRow>
      <SettingRow label={t('ankiAiPriority')}>
        <Select
          ariaLabel={t('ankiAiPriority')}
          value={draft.ankiAiPriority}
          options={[
            { value: 'rules', label: t('ankiStrategyRules') },
            { value: 'aiFormat', label: t('ankiStrategyAiFormat') },
            { value: 'aiDirect', label: t('ankiStrategyAiDirect') },
          ]}
          onChange={(value) => patch({ ankiAiPriority: value as LanSettings['ankiAiPriority'] })}
        />
      </SettingRow>
      <SettingRow label={t('ankiAiFormatPromptLabel')} className={styles.stackCell}>
        <textarea
          className={styles.rulesInput}
          aria-label={t('ankiAiFormatPromptLabel')}
          placeholder={t('ankiAiPromptHint')}
          rows={3}
          spellCheck={false}
          value={draft.ankiAiFormatPrompt}
          onChange={(event) => edit({ ankiAiFormatPrompt: event.target.value })}
          onBlur={commit}
        />
      </SettingRow>
      <SettingRow label={t('ankiAiDirectPromptLabel')} className={styles.stackCell}>
        <textarea
          className={styles.rulesInput}
          aria-label={t('ankiAiDirectPromptLabel')}
          placeholder={t('ankiAiPromptHint')}
          rows={3}
          spellCheck={false}
          value={draft.ankiAiDirectPrompt}
          onChange={(event) => edit({ ankiAiDirectPrompt: event.target.value })}
          onBlur={commit}
        />
      </SettingRow>
    </>
  )
}
