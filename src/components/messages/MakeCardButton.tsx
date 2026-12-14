import { useEffect, useRef, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import {
  ankiAddNote,
  ankiModelFieldNames,
  buildAnkiFields,
  toFieldHtml,
} from '../../services/anki.js'
import { convertReplyWithAi, organizeReplyWithAi } from '../../services/cardAi.js'
import {
  applyCardRules,
  buildSlotFieldsText,
  parseCardRules,
  parseLabeledFields,
  type CardRuleResult,
} from '../../services/cardRules.js'
import { storeCardImages, storeCardVideos, synthesizeCardAudio } from '../../services/cardMedia.js'
import { lanErrorDetail } from '../../services/lan.js'
import { useSettings, type LanSettings } from '../../services/settings.js'
import { IconCardOutline16, IconCheckOutline16 } from '../base/icons.js'
import { IconButton } from '../base/IconButton.js'
import { showToast } from '../base/toastState.js'
import { CardEditor } from './CardEditor.js'

type Phase = 'idle' | 'preparing' | 'editing' | 'submitting' | 'done'
type Strategy = 'rules' | 'aiFormat' | 'aiDirect'

const STRATEGY_ORDER: Strategy[] = ['rules', 'aiFormat', 'aiDirect']

/** 按优先级排方式序：优先方式在前，其余保持固定顺序 */
const strategySequence = (priority: LanSettings['ankiAiPriority']): Strategy[] =>
  [priority, ...STRATEGY_ORDER.filter((item) => item !== priority)]

/** 把「用户提问 / 助手回答」做成 Anki 笔记：先按设置的正则规则提取字段，弹出编辑框确认后入库 */
export const MakeCardButton = ({
  front,
  back,
  source,
}: {
  front: string
  back: string
  source?: string
}) => {
  const t = useTranslate()
  const [phase, setPhase] = useState<Phase>('idle')
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timerRef.current), [])

  /** 编辑框字段草稿；null 表示编辑框关闭 */
  const [editorFields, setEditorFields] = useState<Record<string, string> | null>(null)
  const [editorTags, setEditorTags] = useState('')

  const failed = (error: unknown) => {
    setPhase('idle')
    showToast({
      key: 'makeCardFailed',
      type: 'error',
      params: { message: lanErrorDetail(error) },
    })
  }

  /**
   * 依次尝试开启的制卡方式：正则规则 / AI 按规则格式转换 / AI 直接整理。
   * 第一个产出字段的方式生效；全部未产出（含 AI 请求失败）返回 null，退回默认正反面。
   */
  const extractFields = async (lan: LanSettings): Promise<CardRuleResult | null> => {
    const enabled: Record<Strategy, boolean> = {
      rules: lan.ankiUseRules,
      aiFormat: lan.ankiUseAiFormat,
      aiDirect: lan.ankiUseAiDirect,
    }
    let lastError: unknown = null
    for (const strategy of strategySequence(lan.ankiAiPriority)) {
      if (!enabled[strategy]) {
        continue
      }
      if (strategy === 'rules') {
        const result = applyCardRules(back, parseCardRules(lan.ankiRules))
        if (Object.keys(result.slots).length > 0 || result.tags.length > 0) {
          return result
        }
        continue
      }
      // AI 方式需要 API Key；未配置或请求失败时落到下一个方式
      const apiKey = useSettings.getState().apiKey
      if (!apiKey) {
        continue
      }
      try {
        if (strategy === 'aiFormat') {
          const converted = await convertReplyWithAi(
            apiKey,
            back,
            lan.ankiRules,
            lan.ankiAiFormatPrompt
          )
          const result = applyCardRules(converted, parseCardRules(lan.ankiRules))
          if (Object.keys(result.slots).length > 0 || result.tags.length > 0) {
            return result
          }
        } else {
          const fieldsText = buildSlotFieldsText({
            front: lan.ankiFrontField,
            back: lan.ankiBackField,
            source: lan.ankiSourceField,
            note: lan.ankiNoteField,
          })
          const organized = await organizeReplyWithAi(apiKey, back, fieldsText, lan.ankiAiDirectPrompt)
          const result = parseLabeledFields(organized)
          if (Object.keys(result.slots).length > 0 || result.tags.length > 0) {
            return result
          }
        }
      } catch (error) {
        lastError = error
      }
    }
    if (lastError && STRATEGY_ORDER.every((item) => !enabled[item] || item === 'rules')) {
      // 只有 AI 方式开启且全部请求失败时才把错误抛给用户
      throw lastError
    }
    return null
  }

  /** 组装编辑框初始字段：提取按「部位」产出，再经字段映射落到 Anki 字段 */
  const prepare = async () => {
    const { lan } = useSettings.getState()
    const target = { host: lan.ankiHost, port: lan.ankiPort }
    // 部分 AnkiConnect 兼容实现不支持 modelFieldNames，退回设置里配置的字段名
    let modelFields: string[]
    try {
      const queried = await ankiModelFieldNames(target, lan.ankiModel)
      modelFields =
        Array.isArray(queried) && queried.length > 0
          ? queried
          : [lan.ankiFrontField, lan.ankiBackField]
    } catch {
      modelFields = [lan.ankiFrontField, lan.ankiBackField]
    }
    let effectiveFront = front
    let effectiveBack = back
    let tags = lan.ankiTags
    const extracted = await extractFields(lan)
    if (extracted) {
      // 部位命中覆盖默认值：正面/背面直接替换，来源/笔记覆盖自动内容
      if (extracted.slots.front) {
        effectiveFront = extracted.slots.front
      }
      if (extracted.slots.back) {
        effectiveBack = extracted.slots.back
      }
      if (extracted.tags.length > 0) {
        tags = extracted.tags.join(', ')
      }
    }
    const extras: Record<string, string> = {}
    if (lan.ankiSourceField) {
      const sourceText = extracted?.slots.source ?? source
      if (sourceText) {
        extras[lan.ankiSourceField] = toFieldHtml(sourceText)
      }
    }
    if (lan.ankiNoteField) {
      const noteText = extracted?.slots.note ?? `chat-anki · ${new Date().toLocaleString()}`
      extras[lan.ankiNoteField] = toFieldHtml(noteText)
    }
    const fields = buildAnkiFields(
      modelFields,
      lan.ankiFrontField,
      lan.ankiBackField,
      effectiveFront,
      effectiveBack,
      extras
    )
    setEditorTags(tags)
    setEditorFields(fields)
    setPhase('editing')
  }

  const confirm = async (edited: Record<string, string>, tags: string) => {
    setPhase('submitting')
    try {
      const { lan } = useSettings.getState()
      const target = { host: lan.ankiHost, port: lan.ankiPort }
      // 可选媒体字段在确认后才合成/转存，失败只跳过该字段，不阻塞制卡
      const fields = { ...edited }
      if (lan.ankiAudioField && lan.ankiAudioField in fields) {
        try {
          const audio = await synthesizeCardAudio(back)
          fields[lan.ankiAudioField] = `[sound:${audio.filename}]`
        } catch {
          // 音频合成或转存失败：跳过音频字段
        }
      }
      if (lan.ankiImageField && lan.ankiImageField in fields) {
        try {
          const images = await storeCardImages(back, target)
          if (images) {
            fields[lan.ankiImageField] = images
          }
        } catch {
          // 图片转存失败：跳过图片字段
        }
      }
      if (lan.ankiVideoField && lan.ankiVideoField in fields) {
        try {
          const videos = await storeCardVideos(back, target)
          if (videos) {
            fields[lan.ankiVideoField] = videos
          }
        } catch {
          // 视频转存失败：跳过视频字段
        }
      }
      await ankiAddNote(target, {
        deckName: lan.ankiDeck,
        modelName: lan.ankiModel,
        fields,
        tags: tags
          .split(/[,，、\s]+/)
          .map((tag) => tag.trim())
          .filter(Boolean),
      })
      setEditorFields(null)
      setPhase('done')
      showToast({ key: 'makeCardSuccess' })
      timerRef.current = setTimeout(() => setPhase('idle'), 1500)
    } catch (error) {
      setEditorFields(null)
      failed(error)
    }
  }

  return (
    <>
      <IconButton
        icon={phase === 'done' ? <IconCheckOutline16 /> : <IconCardOutline16 />}
        tooltip={t('makeCard')}
        tooltipPlacement="bottom"
        disabled={phase === 'preparing' || phase === 'submitting'}
        onClick={() => {
          if (phase !== 'idle' && phase !== 'done') {
            return
          }
          setPhase('preparing')
          prepare().catch(failed)
        }}
      />
      {editorFields !== null ? (
        <CardEditor
          deckName={useSettings.getState().lan.ankiDeck}
          modelName={useSettings.getState().lan.ankiModel}
          initialFields={editorFields}
          initialTags={editorTags}
          busy={phase === 'submitting'}
          onConfirm={(fields, tags) => void confirm(fields, tags)}
          onClose={() => {
            setEditorFields(null)
            setPhase('idle')
          }}
        />
      ) : null}
    </>
  )
}
