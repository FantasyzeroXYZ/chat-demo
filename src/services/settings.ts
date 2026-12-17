import { create } from 'zustand'
import type { TtsVoice } from './api/speech.js'
import {
  cardRulesFromLegacy,
  DEFAULT_AI_DIRECT_PROMPT,
  DEFAULT_AI_FORMAT_PROMPT,
  DEFAULT_CARD_RULES,
  normalizeRuleList,
  type CardRuleInput,
} from './cardRules.js'
import { normalizeLocation, type UserLocation } from './location.js'

export type Locale = 'zh-CN' | 'en-US'

/** 主题偏好；默认跟随系统 */
export type ThemePreference = 'light' | 'dark' | 'system'

/** 局域网服务配置：朗读引擎与 MultiTTS / AnkiConnect 的连接参数，整体存一个 JSON 键 */
export type LanSettings = {
  ttsProvider: 'deepseek' | 'multitts'
  multiTtsHost: string
  multiTtsPort: string
  multiTtsVoice: string
  /** MultiTTS 引擎（catalog）筛选：空串表示跟随当前发音人 */
  multiTtsCatalog: string
  multiTtsVolume: number
  ankiHost: string
  ankiPort: string
  ankiDeck: string
  ankiModel: string
  ankiFrontField: string
  ankiBackField: string
  /** 可选字段映射：音频（TTS 朗读）/ 图片（回答中的图片与图表）/ 来源（会话标题）/ 笔记（制卡元数据），空串表示不写入 */
  ankiAudioField: string
  ankiImageField: string
  /** 可选视频字段：直接接收回答里的视频文件（URL 交给 Anki 下载），不走正则提取 */
  ankiVideoField: string
  ankiSourceField: string
  ankiNoteField: string
  ankiTags: string
  /** 制卡字段提取规则：字段下拉取自已连接模型的字段（另含保留名 Tags） */
  ankiRules: CardRuleInput[]
  /** 制卡方式开关：正则规则提取 / AI 按规则格式转换 / AI 直接整理字段 */
  ankiUseRules: boolean
  ankiUseAiFormat: boolean
  ankiUseAiDirect: boolean
  /** 制卡方式优先级：点制卡按钮时最先尝试的方式，未命中自动落到下一个开启的方式 */
  ankiAiPriority: 'rules' | 'aiFormat' | 'aiDirect'
  /** AI 转换 / 整理的提示词，空串表示使用内置默认提示词 */
  ankiAiFormatPrompt: string
  ankiAiDirectPrompt: string
  /** MultiTTS 分句边合成边播，默认开启 */
  streamTts: boolean
  /** 新回复生成完成后自动朗读，默认关闭 */
  autoTts: boolean
}

/** 本机设置，存 localStorage：API Key、语言、主题、位置、朗读音色、开关与局域网服务 */
type Settings = {
  apiKey: string | null
  locale: Locale
  themePreference: ThemePreference
  location: UserLocation | null
  ttsVoice: TtsVoice
  thinking: boolean
  search: boolean
  siderCollapsed: boolean
  /** 用户自定义系统提示词；null 表示未修改，使用默认值 */
  systemPrompt: string | null
  /** 可视化渲染总开关：关闭时六格式行隐藏且不注入任何规范 */
  renderEnabled: boolean
  /** 手柄控制：开启后用手柄以焦点导航方式操作整个界面 */
  gamepadEnabled: boolean
  /** 可视化渲染：各格式独立开关，开启的格式才会向系统提示词注入对应规范 */
  renderFormats: Record<RenderFormat, boolean>
  lan: LanSettings
}

/** 可视化渲染支持的格式：与 ```代码块语言标签及 RenderLang 一一对应 */
export type RenderFormat =
  | 'p5'
  | 'd3'
  | 'echarts'
  | 'three'
  | 'paper'
  | 'jscad'
  | 'mathjs'
  | 'abc'
  | 'alphatab'
  | 'jsxgraph'
  | 'svg'
export const RENDER_FORMATS: RenderFormat[] = [
  'p5',
  'd3',
  'echarts',
  'three',
  'paper',
  'jscad',
  'mathjs',
  'abc',
  'alphatab',
  'jsxgraph',
  'svg',
]

const DEFAULT_RENDER_FORMATS: Record<RenderFormat, boolean> = {
  p5: false,
  d3: false,
  echarts: false,
  three: false,
  paper: false,
  jscad: false,
  mathjs: false,
  abc: false,
  alphatab: false,
  jsxgraph: false,
  svg: false,
}

const KEYS = {
  apiKey: 'chat-demo:api-key',
  locale: 'chat-demo:locale',
  location: 'chat-demo:location',
  themePreference: 'chat-demo:theme-preference',
  ttsVoice: 'chat-demo:tts-voice',
  thinking: 'chat-demo:thinking',
  search: 'chat-demo:search',
  siderCollapsed: 'chat-demo:sider-collapsed',
  systemPrompt: 'chat-demo:system-prompt',
  renderEnabled: 'chat-demo:render-enabled',
  renderFormats: 'chat-demo:render-formats',
  gamepadEnabled: 'chat-demo:gamepad-enabled',
  lan: 'chat-demo:lan-services',
} as const

const read = (key: string) => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

const write = (key: string, value: string | null) => {
  try {
    if (value === null) {
      localStorage.removeItem(key)
    } else {
      localStorage.setItem(key, value)
    }
  } catch {
    // 存储不可用时只在内存中生效
  }
}

/** 位置选择模式跟随浏览器语言，与应用内选择的界面语言无关。 */
export const isChineseBrowser = (): boolean =>
  (typeof navigator === 'undefined' ? 'zh' : navigator.language).toLowerCase().startsWith('zh')

const initialLocale = (): Locale => {
  const saved = read(KEYS.locale)
  if (saved === 'zh-CN' || saved === 'en-US') {
    return saved
  }
  return isChineseBrowser() ? 'zh-CN' : 'en-US'
}

const initialLocation = (): UserLocation | null => {
  try {
    const location = normalizeLocation(JSON.parse(read(KEYS.location) ?? 'null'))
    if (!location) {
      return null
    }
    return isChineseBrowser()
      ? location.region === 'CN' && location.province
        ? location
        : null
      : { region: location.region }
  } catch {
    return null
  }
}

/** 未保存过时跟随系统 */
const initialThemePreference = (): ThemePreference => {
  const saved = read(KEYS.themePreference)
  return saved === 'light' || saved === 'dark' ? saved : 'system'
}

/** 未保存过时使用服务端默认音色 stella（海星） */
const initialTtsVoice = (): TtsVoice => (read(KEYS.ttsVoice) === 'tide' ? 'tide' : 'stella')

const DEFAULT_LAN: LanSettings = {
  ttsProvider: 'deepseek',
  multiTtsHost: '127.0.0.1',
  multiTtsPort: '8774',
  multiTtsVoice: '',
  multiTtsCatalog: '',
  multiTtsVolume: 35,
  ankiHost: '127.0.0.1',
  ankiPort: '8765',
  ankiDeck: 'Default',
  ankiModel: 'Basic',
  ankiFrontField: 'Front',
  ankiBackField: 'Back',
  ankiAudioField: '',
  ankiImageField: '',
  ankiVideoField: '',
  ankiSourceField: '',
  ankiNoteField: '',
  ankiTags: 'chat-anki',
  ankiRules: DEFAULT_CARD_RULES.map((rule) => ({ ...rule })),
  ankiUseRules: true,
  ankiUseAiFormat: false,
  ankiUseAiDirect: false,
  ankiAiPriority: 'rules',
  ankiAiFormatPrompt: DEFAULT_AI_FORMAT_PROMPT,
  ankiAiDirectPrompt: DEFAULT_AI_DIRECT_PROMPT,
  streamTts: true,
  autoTts: false,
}

/** 局域网设置整体存 JSON，缺字段按默认值补齐；旧版规则（文本或 Anki 字段名列表）迁移为部位列表 */
const initialLan = (): LanSettings => {
  try {
    const saved = JSON.parse(read(KEYS.lan) ?? 'null') as Partial<LanSettings> | null
    if (!saved || typeof saved !== 'object') {
      return { ...DEFAULT_LAN }
    }
    const merged = { ...DEFAULT_LAN, ...saved }
    // 旧版这两个提示词默认空串；迁移为内置提示词文本，方便用户在设置里直接删改
    if (!merged.ankiAiFormatPrompt.trim()) {
      merged.ankiAiFormatPrompt = DEFAULT_AI_FORMAT_PROMPT
    }
    if (!merged.ankiAiDirectPrompt.trim()) {
      merged.ankiAiDirectPrompt = DEFAULT_AI_DIRECT_PROMPT
    }
    const legacy = saved.ankiRules as unknown
    if (typeof legacy === 'string') {
      merged.ankiRules = cardRulesFromLegacy(legacy)
    } else if (Array.isArray(legacy) && legacy.some((item) => item && typeof item === 'object' && 'field' in (item as object))) {
      merged.ankiRules = normalizeRuleList(legacy, {
        front: merged.ankiFrontField,
        back: merged.ankiBackField,
        source: merged.ankiSourceField,
        note: merged.ankiNoteField,
      })
    } else if (!Array.isArray(legacy)) {
      merged.ankiRules = DEFAULT_CARD_RULES.map((rule) => ({ ...rule }))
    }
    return merged
  } catch {
    return { ...DEFAULT_LAN }
  }
}

export const useSettings = create<Settings>(() => ({
  apiKey: read(KEYS.apiKey),
  locale: initialLocale(),
  location: initialLocation(),
  themePreference: initialThemePreference(),
  ttsVoice: initialTtsVoice(),
  thinking: read(KEYS.thinking) === 'true',
  search: read(KEYS.search) === 'true',
  siderCollapsed: read(KEYS.siderCollapsed) === 'true',
  // 旧版默认提示词（含退役 tween API add.rect）的残留视为未自定义，避免污染 base
  systemPrompt: (() => {
    const saved = read(KEYS.systemPrompt)
    return saved !== null && saved.includes('add.rect') ? null : saved
  })(),
  renderEnabled: read(KEYS.renderEnabled) === 'true',
  gamepadEnabled: read(KEYS.gamepadEnabled) === 'true',
  renderFormats: (() => {
    try {
      const saved = JSON.parse(read(KEYS.renderFormats) ?? 'null') as Partial<
        Record<RenderFormat, boolean>
      > | null
      return { ...DEFAULT_RENDER_FORMATS, ...(saved && typeof saved === 'object' ? saved : {}) }
    } catch {
      return { ...DEFAULT_RENDER_FORMATS }
    }
  })(),
  lan: initialLan(),
}))

export const setLocale = (locale: Locale) => {
  write(KEYS.locale, locale)
  useSettings.setState({ locale })
}

export const setLocation = (value: UserLocation | null) => {
  const location = normalizeLocation(value)
  write(KEYS.location, location ? JSON.stringify(location) : null)
  useSettings.setState({ location })
}

export const setThemePreference = (themePreference: ThemePreference) => {
  write(KEYS.themePreference, themePreference)
  useSettings.setState({ themePreference })
}

export const setTtsVoice = (ttsVoice: TtsVoice) => {
  write(KEYS.ttsVoice, ttsVoice)
  useSettings.setState({ ttsVoice })
}

export const setApiKey = (apiKey: string | null) => {
  write(KEYS.apiKey, apiKey)
  useSettings.setState({ apiKey })
}

/** 保存自定义系统提示词；null 表示恢复默认 */
export const setSystemPrompt = (systemPrompt: string | null) => {
  write(KEYS.systemPrompt, systemPrompt)
  useSettings.setState({ systemPrompt })
}

/** 可视化渲染总开关 */
export const setRenderEnabled = (renderEnabled: boolean) => {
  write(KEYS.renderEnabled, String(renderEnabled))
  useSettings.setState({ renderEnabled })
}

/** 手柄控制开关：useGamepad 轮询循环随之启停 */
export const setGamepadEnabled = (gamepadEnabled: boolean) => {
  write(KEYS.gamepadEnabled, String(gamepadEnabled))
  useSettings.setState({ gamepadEnabled })
}

/** 设置单个可视化格式的开关；整体写回（值未变时不写盘） */
export const setRenderFormat = (format: RenderFormat, enabled: boolean) => {
  const previous = useSettings.getState().renderFormats
  if (previous[format] === enabled) {
    return
  }
  const renderFormats = { ...previous, [format]: enabled }
  write(KEYS.renderFormats, JSON.stringify(renderFormats))
  useSettings.setState({ renderFormats })
}

export const setThinking = (thinking: boolean) => {
  write(KEYS.thinking, String(thinking))
  useSettings.setState({ thinking })
}

export const setSearch = (search: boolean) => {
  write(KEYS.search, String(search))
  useSettings.setState({ search })
}

export const setSiderCollapsed = (siderCollapsed: boolean) => {
  write(KEYS.siderCollapsed, String(siderCollapsed))
  useSettings.setState({ siderCollapsed })
}

/** 局部更新局域网服务配置，整体覆盖写回；值未变化时不触发写入与重渲染 */
export const setLan = (patch: Partial<LanSettings>) => {
  const previous = useSettings.getState().lan
  const lan = { ...previous, ...patch }
  if ((Object.keys(lan) as (keyof LanSettings)[]).every((key) => previous[key] === lan[key])) {
    return
  }
  write(KEYS.lan, JSON.stringify(lan))
  useSettings.setState({ lan })
}
