import { useTranslate } from '../../i18n/index.js'
import { setLan, useSettings } from '../../services/settings.js'
import { stopReadAloud } from '../../services/speech/readAloud.js'
import { IconSoundOffOutline20, IconSoundOutline20 } from '../base/icons.js'
import { IconButton } from '../base/IconButton.js'
import { showToast } from '../base/toastState.js'

/** 自动朗读快捷开关：顶栏扬声器按钮，点击切换「自动朗读回复」并提示；关闭时顺手停止当前朗读 */
export const AutoTtsButton = () => {
  const t = useTranslate()
  const autoTts = useSettings((state) => state.lan.autoTts)
  return (
    <IconButton
      size="xl"
      tone="primary"
      icon={autoTts ? <IconSoundOutline20 /> : <IconSoundOffOutline20 />}
      tooltip={autoTts ? t('autoTtsDisable') : t('autoTtsEnable')}
      tooltipPlacement="bottom"
      onClick={() => {
        if (autoTts) {
          stopReadAloud()
          showToast({ key: 'autoTtsDisabled' }, { center: true })
        } else {
          showToast({ key: 'autoTtsEnabled' }, { center: true })
        }
        setLan({ autoTts: !autoTts })
      }}
    />
  )
}
