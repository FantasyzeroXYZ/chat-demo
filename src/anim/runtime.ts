import JXG from 'jsxgraph'
import { createJscadScene } from './jscadScene.js'

/**
 * 可视化渲染运行时：独立入口页（anim.html），运行在 sandboxed iframe 中。
 * 父页面 postMessage 传入代码块，这里执行并渲染，状态回传 render-status；
 * 截图 / 录制由父页按钮经 render-screenshot / render-record 触发，
 * 产物以 render-data（dataURL）回传父页，避免父页读跨源 iframe。
 *
 * 分支与格式名一一对应：
 * - p5：p5.js 全局模式（setup/draw），用户代码为普通全局风格
 * - d3：D3.js，用户代码操作预置的 #board 容器
 * - echarts：ECharts，用户代码为 option（JSON 或对象字面量）
 * - three：three.js，预建 scene/camera/renderer，用户代码经 onFrame 驱动动画
 * - paper：paper.js，2D 矢量图（UMD 全局注入），画布已 setup
 * - jscad：OpenJSCAD（@jscad/modeling），main() 返回 3D 实体，自动取景并转为 three.js 预览
 * - abc：abcjs 乐谱（ABC 记谱文本），渲染五线谱；音序回传父页播放（沙箱内无法读本地音源）
 * - mathjs：math.js 逐行计算
 * - jsxgraph：JSXGraph 画板，用户代码用 board.create
 */

type StatusState = 'ok' | 'error'

const post = (state: StatusState, message?: string, stack?: string) => {
  window.parent.postMessage({ type: 'render-status', state, message, stack }, '*')
}

const WIDTH = 640
const HEIGHT = 360

const stageHost = document.getElementById('stage') as HTMLElement
const boardHost = document.getElementById('board') as HTMLElement
const statusEl = document.getElementById('status') as HTMLElement

const show = (el: HTMLElement) => {
  el.style.width = '100%'
  el.style.display = 'flex'
}

/** 需要在 reset 时终止的动画循环 */
let frameRaf = 0

// 父页按钮经消息触发截图/录制/播放；导出数据以 dataURL 回传，避免父页读跨源 iframe
let activeChart: {
  getDataURL: (o?: { pixelRatio?: number; backgroundColor?: string }) => string
} | null = null
let activeThreeHost: HTMLElement | null = null
let activeRender: (() => void) | null = null
let activeDispose: (() => void) | null = null
let recorder: MediaRecorder | null = null
/** 最近一次渲染的语言：截图 / 录制 / 播放消息据此取数据 */
let lastLang = 'p5'

/** 保持画布比例自适应容器：宽度跟随、高度按属性比例，避免拉伸变形 */
const fitCanvas = (canvas: HTMLCanvasElement) => {
  canvas.style.width = '100%'
  canvas.style.height = 'auto'
}

const reset = () => {
  // 移除上一次运行挂载的节点（canvas / svg / 画板），并清掉全局模式残留
  cancelAnimationFrame(frameRaf)
  frameRaf = 0
  recorder?.state === 'recording' && recorder.stop()
  recorder = null
  stageHost.innerHTML = ''
  boardHost.innerHTML = ''
  stageHost.style.display = 'none'
  boardHost.style.display = 'none'
  const target = window as unknown as { [key: string]: unknown }
  for (const key of ['setup', 'draw', '_p5Instance', 'p5']) {
    if (key in target) {
      target[key] = undefined
    }
  }
  activeDispose?.()
  activeDispose = null
  activeChart = null
  activeThreeHost = null
  activeRender = null
}

// ---------------------------------------------------------------- p5

const runP5 = async (code: string) => {
  const P5 = (await import('p5')).default
  // 用户代码为全局风格：捕获 setup / draw，挂到 window 后以全局模式构造 p5
  const capture = new Function(
    `${code}
;return {
  setup: typeof setup === 'function' ? setup : undefined,
  draw: typeof draw === 'function' ? draw : undefined,
}`
  )
  const captured = capture() as {
    setup?: () => void
    draw?: (p?: unknown) => void
  }
  if (!captured.setup && !captured.draw) {
    throw new Error('未找到 setup 或 draw 函数')
  }
  const target = window as unknown as { [key: string]: unknown }
  target.setup = captured.setup
  if (captured.draw) {
    target.draw = captured.draw
  }
  show(stageHost)
  // 全局模式：把 p5 方法安装到 window 并调用 setup/draw
  new (P5 as unknown as new (node?: HTMLElement) => void)()
  // p5 画布默认挂在 body，移入居中容器并等比自适应
  const p5Canvas = document.body.querySelector('canvas')
  if (p5Canvas) {
    stageHost.appendChild(p5Canvas)
    fitCanvas(p5Canvas)
  }
  post('ok')
}

// ---------------------------------------------------------------- d3

const runD3 = async (code: string) => {
  const d3 = await import('d3')
  boardHost.style.width = `${WIDTH}px`
  boardHost.style.height = `${HEIGHT}px`
  show(boardHost)
  new Function('d3', code)(d3, d3)
  post('ok')
}

// ---------------------------------------------------------------- JSXGraph

const runJsxGraph = (code: string) => {
  boardHost.style.width = `${WIDTH}px`
  boardHost.style.height = `${HEIGHT}px`
  show(boardHost)
  const board = JXG.JSXGraph.initBoard('board', {
    boundingbox: [-5, 5, 5, -5],
    axis: true,
    showCopyright: false,
  })
  new Function('board', 'JXG', code)(board, JXG)
  post('ok')
}

// ---------------------------------------------------------------- ECharts

const runECharts = async (code: string) => {
  const echarts = await import('echarts')
  boardHost.style.width = `${WIDTH}px`
  boardHost.style.height = `${HEIGHT}px`
  show(boardHost)
  // 优先按 JSON 解析（模型输出的 option 通常是纯 JSON），失败退回表达式求值
  let option: unknown
  try {
    option = JSON.parse(code)
  } catch {
    option = new Function('echarts', `return (${code})`)(echarts)
  }
  const chart = echarts.init(boardHost)
  chart.setOption(option as Parameters<typeof chart.setOption>[0])
  activeChart = chart as unknown as typeof activeChart
  post('ok')
}

// ---------------------------------------------------------------- three.js

const runThree = async (code: string) => {
  const THREE = await import('three')
  const host = document.createElement('div')
  host.style.width = '100%'
  host.style.maxWidth = `${WIDTH}px`
  host.style.margin = '0 auto'
  stageHost.appendChild(host)
  show(stageHost)
  // preserveDrawingBuffer：toDataURL 导出预览图需要保留帧缓冲
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  renderer.setSize(WIDTH, HEIGHT)
  host.appendChild(renderer.domElement)
  activeThreeHost = host
  fitCanvas(renderer.domElement)
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0xf4f5f7)
  const camera = new THREE.PerspectiveCamera(50, WIDTH / HEIGHT, 0.1, 100)
  camera.position.set(0, 1.5, 5)
  camera.lookAt(0, 0, 0)
  scene.add(new THREE.AmbientLight(0xffffff, 1.2))
  const key = new THREE.DirectionalLight(0xffffff, 2)
  key.position.set(3, 5, 4)
  scene.add(key)
  activeDispose = () => {
    scene.traverse((object) => {
      const resource = object as unknown as {
        isMesh?: boolean
        geometry?: { dispose: () => void }
        material?: { dispose: () => void } | Array<{ dispose: () => void }>
      }
      if (!resource.isMesh) {
        return
      }
      resource.geometry?.dispose()
      const material = resource.material
      if (Array.isArray(material)) {
        for (const item of material) {
          item.dispose()
        }
      } else {
        material?.dispose()
      }
    })
    renderer.dispose()
  }
  const frames: ((t: number) => void)[] = []
  const api = {
    THREE,
    scene,
    camera,
    renderer,
    onFrame: (fn: (t: number) => void) => frames.push(fn),
  }
  new Function('THREE', 'scene', 'camera', 'renderer', 'onFrame', code)(
    api.THREE,
    api.scene,
    api.camera,
    api.renderer,
    api.onFrame
  )
  post('ok')
  const start = performance.now()
  const loop = (now: number) => {
    const t = (now - start) / 1000
    for (const fn of frames) {
      try {
        fn(t)
      } catch (error) {
        cancelAnimationFrame(frameRaf)
        post('error', error instanceof Error ? error.message : String(error))
        return
      }
    }
    renderer.render(scene, camera)
    frameRaf = requestAnimationFrame(loop)
  }
  frameRaf = requestAnimationFrame(loop)
}

// ---------------------------------------------------------------- paper.js

const runPaper = async (code: string) => {
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  stageHost.appendChild(canvas)
  show(stageHost)
  // paper.js 官方 UMD 构建（CopyPlugin 拷贝到 /paper/），script 注入后使用全局 paper：
  // ESM 命名空间对象属性只读，paper.setup 无法在命名空间上调用
  await new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'paper/paper-core.min.js'
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('paper.js 加载失败'))
    document.head.appendChild(script)
  })
  const paper = (window as unknown as { paper?: { setup: (c: HTMLCanvasElement) => void } }).paper
  if (!paper) {
    throw new Error('paper.js 未就绪')
  }
  paper.setup(canvas)
  new Function('paper', code)(paper, paper)
  fitCanvas(canvas)
  post('ok')
}

// ---------------------------------------------------------------- OpenJSCAD 机械建模

const runJscad = async (code: string) => {
  const host = document.createElement('div')
  host.style.width = '100%'
  host.style.maxWidth = `${WIDTH}px`
  host.style.margin = '0 auto'
  const model = await createJscadScene(code, host, WIDTH, HEIGHT)
  stageHost.appendChild(host)
  show(stageHost)
  fitCanvas(host.querySelector('canvas') as HTMLCanvasElement)
  activeThreeHost = host
  activeRender = model.render
  activeDispose = model.dispose
  post('ok')
  const start = performance.now()
  const loop = (now: number) => {
    const t = (now - start) / 1000
    model.spin.rotation.y = t * 0.3
    for (const fn of model.frames) {
      try {
        fn(t)
      } catch (error) {
        cancelAnimationFrame(frameRaf)
        post('error', error instanceof Error ? error.message : String(error))
        return
      }
    }
    model.render()
    frameRaf = requestAnimationFrame(loop)
  }
  frameRaf = requestAnimationFrame(loop)
}

// ---------------------------------------------------------------- abcjs 乐谱

const runAbc = async (code: string) => {
  const ABCJS = await import('abcjs')
  // 乐谱按容器宽度整体缩放（viewBox 已设置），不固定像素宽
  boardHost.style.width = '100%'
  boardHost.style.maxWidth = `${WIDTH}px`
  boardHost.style.height = 'auto'
  show(boardHost)
  const visualObjects = (ABCJS.renderAbc(boardHost, code) ?? []) as { synth?: unknown }[] &
    unknown[]
  if (visualObjects.length === 0) {
    throw new Error('abc 记谱解析结果为空')
  }
  // 乐谱宽度超出容器时整体缩放适配（viewBox + 100% 宽），避免横向截断
  const svg = boardHost.querySelector('svg')
  if (svg) {
    const width = svg.getAttribute('width')
    const height = svg.getAttribute('height')
    if (width && height && !svg.getAttribute('viewBox')) {
      svg.setAttribute('viewBox', `0 0 ${Number.parseFloat(width)} ${Number.parseFloat(height)}`)
    }
    svg.removeAttribute('width')
    svg.removeAttribute('height')
    svg.style.width = '100%'
    svg.style.height = 'auto'
  }
  // iframe 是无 opaque 源的沙箱，abcjs 内部 XHR 无法读取同源音源；
  // 这里只把解析好的音序交给父页面，播放与音源加载都在父页面完成。
  const tune = visualObjects[0] as { setUpAudio?: (options?: object) => unknown }
  const sequence = tune.setUpAudio?.({})
  if (sequence !== undefined) {
    window.parent.postMessage({ type: 'render-sequence', sequence }, '*')
  }
  post('ok')
}

// ---------------------------------------------------------------- math.js 计算

/** math.js 计算：每行一个表达式或赋值，逐行求值并显示结果 */
const runMathJs = async (code: string) => {
  const { create, all } = await import('mathjs')
  const math = create(all)
  boardHost.style.width = `${WIDTH}px`
  boardHost.style.height = 'auto'
  boardHost.style.background = '#ffffff'
  boardHost.style.padding = '12px'
  show(boardHost)
  const scope: Record<string, unknown> = {}
  const lines = code
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

  for (const line of lines) {
    const row = document.createElement('div')
    row.style.cssText =
      'font: 15px/26px ui-monospace, monospace; color: #222222; white-space: pre-wrap;'
    try {
      const result = math.evaluate(line, scope)
      const text = result === undefined ? '' : math.format(result, { precision: 12 })
      row.textContent = text ? `${line}  =  ${text}` : line
    } catch (error) {
      row.style.color = '#c0392b'
      row.textContent = `${line}  ✗  ${error instanceof Error ? error.message : String(error)}`
    }
    boardHost.appendChild(row)
  }
  post('ok')
}

// ---------------------------------------------------------------- 截图与录制

const blobToDataURL = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => resolve(reader.result as string)
    reader.onerror = () => reject(new Error('读取录制数据失败'))
    reader.readAsDataURL(blob)
  })

/** 截取当前渲染内容为 dataURL（canvas 直接导出；SVG 序列化） */
const screenshotDataURL = (lang: string): string | null => {
  activeRender?.()
  if (lang === 'p5') {
    const canvas = stageHost.querySelector('canvas')
    return canvas ? (canvas as HTMLCanvasElement).toDataURL('image/png') : null
  }
  if ((lang === 'three' || lang === 'jscad') && activeThreeHost) {
    const canvas = activeThreeHost.querySelector('canvas')
    return canvas ? (canvas as HTMLCanvasElement).toDataURL('image/png') : null
  }
  if (lang === 'echarts' && activeChart) {
    return activeChart.getDataURL({ pixelRatio: 2, backgroundColor: '#ffffff' })
  }
  if (lang === 'paper') {
    const canvas = stageHost.querySelector('canvas')
    return canvas ? (canvas as HTMLCanvasElement).toDataURL('image/png') : null
  }
  const svg = boardHost.querySelector('svg')
  if (svg) {
    const xml = new XMLSerializer().serializeToString(svg)
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`
  }
  return null
}

const startRecording = () => {
  // p5 / paper 在舞台容器；three / jscad 在 three 宿主；echarts（含其他 canvas 输出）在画板容器里找
  const canvas =
    (lastLang === 'p5' || lastLang === 'paper'
      ? (stageHost.querySelector('canvas') as HTMLCanvasElement | null)
      : null) ??
    (activeThreeHost?.querySelector('canvas') as HTMLCanvasElement | null) ??
    (boardHost.querySelector('canvas') as HTMLCanvasElement | null)
  if (!canvas || typeof canvas.captureStream !== 'function') {
    post('error', '当前格式不支持录制')
    return
  }
  const stream = canvas.captureStream(30)
  const chunks: Blob[] = []
  const mediaRecorder = new MediaRecorder(stream, { mimeType: 'video/webm' })
  mediaRecorder.ondataavailable = (event) => {
    if (event.data.size > 0) {
      chunks.push(event.data)
    }
  }
  mediaRecorder.onstop = () => {
    void (async () => {
      const blob = new Blob(chunks, { type: 'video/webm' })
      const url = await blobToDataURL(blob)
      window.parent.postMessage(
        { type: 'render-data', download: { url, filename: 'render.webm' }, isVideo: true },
        '*'
      )
    })()
  }
  mediaRecorder.start()
  recorder = mediaRecorder
}

// ---------------------------------------------------------------- 协议

/** 上报当前可见内容的高度，父页据此调整 iframe 高度（外框不出现多余空白） */
const postSize = () => {
  const visible = [stageHost, boardHost].find((el) => el.style.display !== 'none')
  if (visible) {
    const height = Math.ceil(visible.getBoundingClientRect().height)
    if (height > 0) {
      window.parent.postMessage({ type: 'render-size', height }, '*')
    }
  }
}

const run = async (lang: string, code: string) => {
  reset()
  lastLang = lang
  statusEl.textContent = ''
  setTimeout(postSize, 60)
  try {
    if (lang === 'p5') {
      await runP5(code)
    } else if (lang === 'd3') {
      await runD3(code)
    } else if (lang === 'echarts') {
      await runECharts(code)
    } else if (lang === 'three') {
      await runThree(code)
    } else if (lang === 'paper') {
      await runPaper(code)
    } else if (lang === 'jscad') {
      await runJscad(code)
    } else if (lang === 'abc') {
      await runAbc(code)
    } else if (lang === 'mathjs') {
      await runMathJs(code)
    } else if (lang === 'jsxgraph') {
      runJsxGraph(code)
    } else {
      post('error', `unknown render lang: ${lang}`)
    }
  } catch (error) {
    post(
      'error',
      error instanceof Error ? error.message : String(error),
      error instanceof Error ? error.stack : undefined
    )
  }
  setTimeout(postSize, 60)
}

window.addEventListener('resize', postSize)

window.addEventListener('message', (event) => {
  const data = event.data as { type?: string; lang?: string; code?: string; action?: string } | null
  if (!data || typeof data !== 'object') {
    return
  }
  if (data.type === 'render-run' && typeof data.code === 'string') {
    void run(data.lang ?? 'p5', data.code)
    return
  }
  if (data.type === 'render-screenshot') {
    const url = screenshotDataURL(lastLang)
    if (url) {
      window.parent.postMessage(
        { type: 'render-data', download: { url, filename: 'render.png' }, isVideo: false },
        '*'
      )
    } else {
      post('error', '截图失败：未找到渲染内容')
    }
    return
  }
  if (data.type === 'render-record') {
    if (recorder?.state === 'recording') {
      recorder.stop()
    } else {
      startRecording()
    }
    return
  }
})

// 运行时就绪信号：父页收到后才下发代码，避免父页直接读跨源 iframe 的 document
window.parent.postMessage({ type: 'render-ready' }, '*')
