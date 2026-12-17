import { getSessionStyleText } from '../styles.js'
import { RENDER_FORMATS, useSettings, type RenderFormat } from '../settings.js'

/** 默认系统提示词：身份声明。可视化规范由各格式开关控制，不烘焙进默认值 */
export const DEFAULT_SYSTEM_PROMPT = '该助手为DeepSeek，由深度求索公司创造。'

/**
 * 各格式的输出规范：每段自带 ### 标题与最短示例（成熟库不解释 API，只给范式），
 * 仅在对应开关开启时拼入系统提示词。
 */
const RENDER_SECTIONS: Record<RenderFormat, string> = {
  p5: `### \`\`\`p5 —— 动画（p5.js 全局模式）

定义 setup() 与 draw()，直接调用 p5 全局函数，不要 import、不要 new p5。

示例：
\`\`\`p5
function setup() { createCanvas(640, 360) }
function draw() {
  background(24)
  noStroke()
  fill('#6172d6')
  circle(width / 2 + sin(frameCount * 0.05) * 120, height / 2, 80)
}
\`\`\``,
  d3: `### \`\`\`d3 —— 数据图表（D3 v7）

普通 JS，作用域已注入 d3；容器是 640×360 的 div，用 d3.select('#board').append('svg') 绘制。

示例：
\`\`\`d3
const svg = d3.select('#board').append('svg').attr('width', 640).attr('height', 360)
const data = [42, 18, 30, 25, 60]
svg.selectAll('rect').data(data).join('rect')
  .attr('x', (d, i) => i * 110 + 40).attr('y', d => 340 - d * 4)
  .attr('width', 70).attr('height', d => d * 4).attr('fill', '#6172d6')
\`\`\``,
  echarts: `### \`\`\`echarts —— 图表（ECharts）

代码是一个 option 对象（纯 JSON），容器为 640×360。

示例：
\`\`\`echarts
{
  "xAxis": { "type": "category", "data": ["一", "二", "三", "四"] },
  "yAxis": { "type": "value" },
  "series": [{ "type": "bar", "data": [42, 18, 30, 25] }]
}
\`\`\``,
  three: `### \`\`\`three —— 3D 场景（three.js）

普通 JS；作用域已注入 THREE、scene、camera（位于 z=5 朝向原点）、renderer 与灯光，用 onFrame((t) => {...}) 注册每帧回调（t 为秒数），不要自建渲染循环。

示例：
\`\`\`three
const cube = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.5, 1.5), new THREE.MeshNormalMaterial())
scene.add(cube)
onFrame((t) => {
  cube.rotation.x = t * 0.8
  cube.rotation.y = t
})
\`\`\``,
  abc: `### \`\`\`abc —— 乐谱（abcjs）

代码是**纯 ABC 记谱文本**（不要写 JS），X:/M:/L:/K: 开头，渲染五线谱并附播放按钮。支持：
- 和弦：在音符前加双引号和弦名，如 \`"G"C2 E2 "Am"A4\`
- 多声部：用 V: 声部行，每个 V: 后写该声部的音符行
- 歌词：用 w: 行逐音对齐

示例：
\`\`\`abc
X:1
T:Score
M:4/4
L:1/4
K:C
"C"G C E G | "F"A G F E | "C"C2 z2
\`\`\``,
  alphatab: `### \`\`\`alphatab —— 乐谱 Tab（alphaTab）

代码是**纯 alphaTex 文本**（不要写 JS），渲染五线谱/六线谱并附播放按钮（alphaSynth 合成）。语法：
- 头部：\`\\title "曲名"\` \`\\tempo 120\`；每条音轨 \`\\track "名称"\`，随后一行 \`\\instrument 0\`（GM 音色编号，0=钢琴 30=失真吉他 41=小提琴），音轨块以单独一行 \`.\` 开始
- 普通乐器直接写音名，如 \`C4 E4 G4\`（八度数字跟音名，# 升 b 降）；吉他/贝斯用 \`弦.品\`（如 \`3.3\` = 3 弦 3 品，1 弦在最上）
- 时值写在音前：\`:4\` 四分 \`:8\` 八分 \`:16\` 十六分 \`:4.\` 附点；休止 \`r\`；小节线 \`|\`

示例（钢琴单声部）：
\`\`\`alphatab
\\title "示例"
\\tempo 100
\\track "钢琴"
\\instrument 0
\\tuning none
.
:4 C4 E4 G4 C5 | G4 E4 C4 r
\`\`\`

示例（吉他 Tab）：
\`\`\`alphatab
\\title "示例"
\\tempo 90
\\track "吉他"
\\instrument 30
.
:4 3.3 3.3 5.3 5.3 | :8 3.3 3.3 5.3 5.3 6.3 6.3 5.3 5.3
\`\`\``,
  paper: `### \`\`\`paper —— 2D 矢量图（paper.js）

代码是普通 JS 语句，作用域已注入 paper（画布 640×360 已 setup）。矢量图形用 paper.Path / paper.PointCircle 等，动画用 paper.view.onFrame。

示例：
\`\`\`paper
const path = new paper.Path()
path.strokeColor = '#6172d6'
path.strokeWidth = 3
for (let i = 0; i <= 20; i++) {
  path.add(new paper.Point(20 + i * 30, 180 + Math.sin(i / 3) * 100))
}
\`\`\``,
  jscad: `### \`\`\`jscad —— 机械建模（OpenJSCAD）

代码按 JSCAD 惯例定义 main() 并返回 3D 实体（可返回数组），作用域已注入 jscad（@jscad/modeling 全部模块）。3D 实体用 primitives.cube/cuboid/cylinder/sphere + transforms.rotate/translate 组合。

示例：
\`\`\`jscad
const { cuboid, cylinder, translate } = jscad
function main() {
  const base = cuboid({ size: [30, 20, 5] })
  const post = translate([0, 0, 7.5], cylinder({ radius: 4, height: 10 }))
  return [base, post]
}
\`\`\``,
  mathjs: `### \`\`\`mathjs —— 计算（math.js）

代码每行一个表达式或赋值，每行的求值结果会自动逐行显示。变量名只能用英文，不要 import、不要 console.log、不要输出注释。

示例：
\`\`\`mathjs
r = 5
area = pi * r^2
sqrt(16) + 2^10
\`\`\``,
  jsxgraph: `### \`\`\`geometry —— 交互几何图（JSXGraph）

普通 JS，作用域已注入 board 与 JXG，用 board.create() 添加元素。

示例：
\`\`\`geometry
const p = board.create('point', [1, 2], { name: 'A' })
const q = board.create('point', [4, 1], { name: 'B' })
board.create('line', [p, q])
board.create('circle', [p, q])
\`\`\``,
  svg: `### \`\`\`svg —— 矢量图（SVG）
输出完整的 SVG 源码，必须是合法的 <svg> 根元素（含 xmlns="http://www.w3.org/2000/svg"、viewBox 与宽高），可用 rect/circle/path/text/linearGradient 等元素与内联样式绘制图标、示意图、图表、插画。不要输出 HTML 外壳、Markdown 或 JS，只输出 SVG 本身；不要引用外部图片/字体，确保离线可显示。

示例（注意语言标签后附的名称）：
\`\`\`svg 渐变问候卡片
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 120" width="480" height="240">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#6172d6"/><stop offset="1" stop-color="#9aa8f0"/>
  </linearGradient></defs>
  <rect x="10" y="10" width="220" height="100" rx="16" fill="url(#g)"/>
  <text x="120" y="68" text-anchor="middle" fill="#fff" font-size="22">Hello SVG</text>
</svg>
\`\`\``,
}

/** 请求使用的系统提示词：用户自定义优先；仅注入已开启格式的规范 */
export const getSystemPrompt = (sessionId?: string | null): string => {
  const { systemPrompt, renderEnabled, renderFormats } = useSettings.getState()
  const base = systemPrompt ?? DEFAULT_SYSTEM_PROMPT
  const enabled = renderEnabled ? RENDER_FORMATS.filter((format) => renderFormats[format]) : []
  // 当前会话选择的回答风格：附加在系统提示词与渲染规范之间，未选择时不附加
  const style = getSessionStyleText(sessionId)
  const prompt = style ? `${base}\n\n## 回答风格\n\n${style}` : base
  if (enabled.length === 0) {
    return prompt
  }
  const intro =
    enabled.length === 1
      ? '用户开启了可渲染代码块，当用户要求可视化时可输出下列格式，前端会自动渲染；未列出的格式不要输出。'
      : `用户开启了 ${enabled.length} 种可渲染代码块，当用户要求可视化时选择最合适的一种输出，前端会自动渲染；未列出的格式不要输出。`
  const naming =
    '\n\n每个可渲染代码块都必须在语言标签后附一个简短名称（2–20 字，概括内容，不含路径或特殊符号），例如 ` ```mermaid 登录流程`、` ```svg 渐变卡片`、` ```echarts 销售图表`。该名称作为预览名称与下载文件名，前端不显示则无法正确命名下载。'
  const sections = enabled.map((format) => RENDER_SECTIONS[format]).join('\n\n')
  return `${prompt}\n\n## 可渲染代码块\n\n${intro}${naming}\n\n${sections}`
}
